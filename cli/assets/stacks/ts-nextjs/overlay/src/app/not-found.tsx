import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <p className="text-lg font-semibold">Page not found</p>
      <Link href="/" className="underline underline-offset-4">
        Back to the home page
      </Link>
    </div>
  );
}
