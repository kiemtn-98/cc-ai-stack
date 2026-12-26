import './check-env';
// Before the framework, so error reporting can hook into it.
import './instrument';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { setupHttp } from './http';
import { AppLogger } from './logging/app-logger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new AppLogger() });
  // First, so that the request id covers everything that follows.
  setupHttp(app);
  configureApp(app);
  app.enableShutdownHooks();
  const config = new DocumentBuilder().setTitle('__PROJECT_NAME__').build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
  await app.listen(process.env.PORT || 3001);
}
void bootstrap();
