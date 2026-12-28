import { BadRequestException, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiQuery } from '@nestjs/swagger';
import type { Response } from 'express';
import { Binary } from '../auth/public';
import type { AuthRequest } from '../auth/request';
import { pageRequest } from '../items/page';
import { attachment, cleanName } from './content';
import { FilesService } from './files.service';

// The largest value of the integer id column.
const MAX_ID = 2_147_483_647;

function fileId(value: string): number {
  const id = /^\d+$/.test(value) ? Number(value) : 0;
  if (id < 1 || id > MAX_ID) throw new NotFoundException('No such file');
  return id;
}

// Every route needs a sign-in (the guard of the auth module), and each account sees its own files.
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** The body of the request is the file itself. */
  @Post()
  @Binary()
  @ApiConsumes('application/octet-stream')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  upload(@Req() request: AuthRequest, @Query('name') name?: string) {
    const clean = cleanName(name);
    if (!clean) throw new BadRequestException(['name must be the name of the file, at most 255 characters']);
    return this.files.upload(request.user!.id, clean, request);
  }

  @Get()
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  list(@Req() request: AuthRequest, @Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    const page = pageRequest(limit, cursor);
    return this.files.list(request.user!.id, page.limit, page.before);
  }

  @Get(':id/content')
  async content(@Req() request: AuthRequest, @Param('id') id: string, @Res({ passthrough: true }) response: Response) {
    const file = await this.files.content(request.user!.id, fileId(id));
    // Always saved, never shown: a browser must not run what somebody uploaded.
    response.set('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.stream, { type: file.type, length: file.size, disposition: attachment(file.name) });
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.files.remove(request.user!.id, fileId(id));
  }
}
