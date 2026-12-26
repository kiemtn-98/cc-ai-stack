import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { CreateItemDto } from './create-item.dto';
import { ItemsService } from './items.service';
import { pageRequest } from './page';

@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  list(@Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    const page = pageRequest(limit, cursor);
    return this.items.list(page.limit, page.before);
  }

  @Post()
  create(@Body() body: CreateItemDto) {
    return this.items.create(body.title);
  }
}
