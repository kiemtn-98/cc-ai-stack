import { Controller, Get, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { subscriber } from './access';
import { EventsService } from './events.service';

// Server-sent events: "data: <list that changed>". Not part of the REST description.
@ApiExcludeController()
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  stream(@Req() request: Request, @Res() response: Response): void {
    // Express answers HEAD with the handler of GET: the stream would be held, with everything sent thrown away.
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    this.events.add(response, subscriber(request));
  }
}
