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
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../users/user.types.js';
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas.js';
import { CredentialsService } from './credentials.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Create an account' })
  @ApiCreatedResponse({ description: 'Account created' })
  @ApiConflictResponse({ description: 'Email is already registered' })
  async register(@Body({ schema: registerSchema }) body: RegisterInput) {
    const user = await this.credentials.register(body);
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    return { user, ...tokens };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ description: 'Signed in' })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  async login(@Body({ schema: loginSchema }) body: LoginInput) {
    const user = await this.credentials.verify(body);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    return { user, ...tokens };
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
