import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** Links between pages; they keep the visitor in their language. */
export const { Link, usePathname } = createNavigation(routing);
export default Link;
