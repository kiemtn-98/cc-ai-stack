import { defaultLocale } from './config';

// Dates are written on the server, which runs in UTC: name the time zone of your visitors, or the two disagree.
export const timeZone = defaultLocale === 'vi' ? 'Asia/Ho_Chi_Minh' : 'UTC';
