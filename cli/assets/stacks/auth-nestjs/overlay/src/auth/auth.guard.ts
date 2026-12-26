import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, UnsupportedMediaTypeException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { ACCESS_COOKIE } from './cookies';
import { PUBLIC } from './public';
import { bearer, cookie, type AuthRequest } from './request';

const READS = ['GET', 'HEAD', 'OPTIONS'];
const JSON_TYPE = /^application\/([\w.-]+\+)?json\s*(;|$)/i;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    // Against forged requests, next to "SameSite": a form on another site cannot send JSON.
    const type = request.headers['content-type'];
    if (!READS.includes(request.method) && type && !JSON_TYPE.test(type)) {
      throw new UnsupportedMediaTypeException('Send application/json');
    }
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    request.user = await this.auth.userOf(bearer(request) ?? cookie(request, ACCESS_COOKIE));
    if (!request.user) throw new UnauthorizedException('Sign in first');
    return true;
  }
}
