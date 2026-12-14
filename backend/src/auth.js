import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

export const hashPassword = (password) => bcrypt.hash(password, 12)
export const verifyPassword = (password, passwordHash) => bcrypt.compare(password, passwordHash)

export function createToken(user, secret) {
  return jwt.sign({ sub: String(user.id), role: user.role }, secret, { expiresIn: '2h', issuer: 'encore-api' })
}

export function readToken(token, secret) {
  return jwt.verify(token, secret, { issuer: 'encore-api' })
}
