import { z } from 'zod';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(128);

export const registerSchema = z.object({
  email,
  name: z.string().trim().min(2).max(80),
  password,
});

export const loginSchema = z.object({
  email,
  password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1).max(512),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
