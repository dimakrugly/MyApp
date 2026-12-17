import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { UsersService } from '../users/users.service.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput) {
    const passwordHash = await this.passwordHasher.hash(input.password);
    return this.users.create({
      email: input.email,
      name: input.name,
      passwordHash,
    });
  }

  async verify(input: LoginInput) {
    const found = await this.users.findCredentials(input.email);
    const valid = await this.passwordHasher.verify(
      input.password,
      found?.passwordHash,
    );

    if (!valid || !found) {
      return null;
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(
        found.id,
        await this.passwordHasher.hash(input.password),
      );
    }

    const { passwordHash: _passwordHash, ...user } = found;
    return user;
  }
}
