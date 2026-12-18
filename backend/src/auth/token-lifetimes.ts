/** Access tokens can't be revoked before they expire, so keep them short. */
export const ACCESS_TOKEN_TTL = '15m';
/** A refresh token unused for this long expires, and the user signs in again. */
export const REFRESH_TOKEN_TTL = '30d';
/** However often it rotates, a sign-in ends after this long. */
export const REFRESH_TOKEN_ABSOLUTE_TTL = '90d';
