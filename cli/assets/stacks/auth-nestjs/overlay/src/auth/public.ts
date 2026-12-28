import { SetMetadata } from '@nestjs/common';

export const PUBLIC = 'auth:public';

/** A route, or a controller, that anyone may call. Everything else needs a sign-in. */
export const Public = () => SetMetadata(PUBLIC, true);

export const BINARY = 'auth:binary';

/** A route whose body is a file (application/octet-stream) and not JSON. */
export const Binary = () => SetMetadata(BINARY, true);
