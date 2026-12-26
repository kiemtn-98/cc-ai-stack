import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health/health.controller';
import { ItemsController } from './items/items.controller';
import { ItemsService } from './items/items.service';
import { ObservabilityModule } from './observability.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [ObservabilityModule, PrismaModule, AuthModule],
  controllers: [HealthController, ItemsController],
  providers: [ItemsService],
})
export class AppModule {}
