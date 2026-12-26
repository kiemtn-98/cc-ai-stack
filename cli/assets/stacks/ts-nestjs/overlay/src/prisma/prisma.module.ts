import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// One client, and so one connection pool, for every module of the app.
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
