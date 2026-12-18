import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  TokenService,
} from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../users/user.types.js';
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type LoginInput,
  type RefreshTokenInput,
  type RegisterInput,
} from './auth.schemas.js';
import { CredentialsService } from './credentials.service.js';

/**
 * Per IP, on top of the global 100 a minute: sign-in and sign-up are where
 * passwords get guessed and accounts get mass-created.
 */
const CREDENTIALS_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
/** A client refreshes about every 15 minutes; this leaves room for retries. */
const REFRESH_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
  ) {}

  @Public()
  @Throttle(CREDENTIALS_THROTTLE)
  @Post('register')
  @ApiOperation({ summary: 'Create an account' })
  @ApiCreatedResponse({
    description: 'Account created: { user, accessToken, expiresIn, refreshToken }',
  })
  @ApiConflictResponse({ description: 'Email is already registered' })
  @ApiTooManyRequestsResponse({ description: 'Too many attempts' })
  async register(@Body({ schema: registerSchema }) body: RegisterInput) {
    const user = await this.credentials.register(body);
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    return { user, ...tokens };
  }

  @Public()
  @Throttle(CREDENTIALS_THROTTLE)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({
    description: 'Signed in: { user, accessToken, expiresIn, refreshToken }',
  })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiTooManyRequestsResponse({ description: 'Too many attempts' })
  async login(@Body({ schema: loginSchema }) body: LoginInput) {
    const user = await this.credentials.verify(body);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    return { user, ...tokens };
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Exchange a refresh token for a new access and refresh token',
    description:
      'Each refresh token works once. Reusing one signs out every device ' +
      'holding a token from the same sign-in: the client must sign in again.',
  })
  @ApiOkResponse({ description: '{ accessToken, expiresIn, refreshToken }' })
  @ApiUnauthorizedResponse({
    description: 'Unknown, expired or already used refresh token',
  })
  refresh(@Body({ schema: refreshTokenSchema }) body: RefreshTokenInput) {
    return this.tokens.refresh(body.refreshToken);
  }

  /**
   * Public, because the access token may already have expired when the user
   * signs out. Answers 204 for unknown tokens too (RFC 7009).
   */
  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out this device (revokes its refresh token)' })
  @ApiNoContentResponse({ description: 'Signed out' })
  async logout(@Body({ schema: refreshTokenSchema }) body: RefreshTokenInput) {
    await this.tokens.revoke(body.refreshToken);
  }

  @Post('logout-all')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Sign out every device',
    description:
      'Revokes every refresh token of the account. Access tokens already ' +
      'issued keep working until they expire (at most 15 minutes).',
  })
  @ApiNoContentResponse({ description: 'Signed out everywhere' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  async logoutAll(@CurrentUser('id') userId: string) {
    await this.tokens.revokeAll(userId);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the current account' })
  @ApiOkResponse({ description: 'Current account' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token' })
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }
}
