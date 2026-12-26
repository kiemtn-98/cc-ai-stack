import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LoginLimit } from './login-limit';

// Every route needs a sign-in, unless it is marked "@Public()".
@Module({
  controllers: [AuthController],
  providers: [AuthService, LoginLimit, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AuthModule {}
