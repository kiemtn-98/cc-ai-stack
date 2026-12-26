import { notFound } from 'next/navigation';

// Any other address under a language is the "not found" page of that language.
export default function Rest() {
  notFound();
}
