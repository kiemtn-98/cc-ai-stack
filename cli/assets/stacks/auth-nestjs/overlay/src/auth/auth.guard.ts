import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, UnsupportedMediaTypeException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { ACCESS_COOKIE } from './cookies';
import { BINARY, PUBLIC } from './public';
import { bearer, cookie, type AuthRequest } from './request';

const READS = ['GET', 'HEAD', 'OPTIONS'];
const JSON_TYPE = /^application\/([\w.-]+\+)?json\s*(;|$)/i;
const BINARY_TYPE = /^application\/octet-stream\s*(;|$)/i;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    // Against forged requests, next to "SameSite": a form on another site can send neither JSON nor raw bytes.
    const type = request.headers['content-type'];
    const binary = this.reflector.getAllAndOverride<boolean>(BINARY, [context.getHandler(), context.getClass()]);
    if (!READS.includes(request.method)) {
      // A file route insists on the header: another site can send bytes without any, and no preflight would ask.
      if (binary && !BINARY_TYPE.test(type ?? '')) throw new UnsupportedMediaTypeException('Send application/octet-stream');
      if (!binary && type && !JSON_TYPE.test(type)) throw new UnsupportedMediaTypeException('Send application/json');
    }
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    request.user = await this.auth.userOf(bearer(request) ?? cookie(request, ACCESS_COOKIE));
    if (!request.user) throw new UnauthorizedException('Sign in first');
    return true;
  }
}
