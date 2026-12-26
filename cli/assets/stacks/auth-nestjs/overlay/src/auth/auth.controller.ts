// Browsers get the tokens as cookies scripts cannot read; apps send "X-Auth-Mode: token" and get them in the body.
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService, type User } from './auth.service';
import { clearSessionCookies, REFRESH_COOKIE, setSessionCookies } from './cookies';
import { CredentialsDto, RefreshTokenDto } from './credentials.dto';
import { Public } from './public';
import { clientAddress, cookie, wantsTokens, type AuthRequest } from './request';
import type { Tokens } from './tokens';

const session = (request: Request, response: Response, { accessToken, refreshToken, ...user }: User & Tokens) => {
  if (wantsTokens(request)) return { ...user, accessToken, refreshToken };
  setSessionCookies(request, response, { accessToken, refreshToken });
  return user;
};

/** The token of the body for an app, of the cookie for a browser: never one for the other. */
const refreshToken = (request: Request, body?: RefreshTokenDto) =>
  wantsTokens(request) ? body?.refreshToken : cookie(request, REFRESH_COOKIE);

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  async register(@Body() body: CredentialsDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return session(request, response, await this.auth.register(body.email, body.password));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: CredentialsDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return session(request, response, await this.auth.login(body.email, body.password, clientAddress(request)));
  }

  @Public()
  @Post('refresh')
  async refresh(@Body() body: RefreshTokenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const tokens = await this.auth.refresh(refreshToken(request, body));
    if (wantsTokens(request)) {
      response.status(200);
      return tokens;
    }
    setSessionCookies(request, response, tokens);
    response.status(204);
    return undefined;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body() body: RefreshTokenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(refreshToken(request, body));
    if (!wantsTokens(request)) clearSessionCookies(request, response);
  }

  @Get('me')
  me(@Req() request: AuthRequest): User {
    return request.user!;
  }
}
