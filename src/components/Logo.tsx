/** The mark of the app: the sun over a tilted panel, with a crop under it. */
export function Logo({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="24" cy="6.5" r="3" fill="var(--color-sun)" stroke="none" />
      <path d="M4 16.5 22 9.5M13 13v15M4 28h24" />
      <path d="M22 28v-6M22 23c0-2.5 1.7-4 4.5-4 0 2.7-1.7 4-4.5 4zM22 25c0-2-1.3-3.2-3.5-3.2 0 2.1 1.3 3.2 3.5 3.2z" stroke="var(--color-accent)" />
    </svg>
  );
}
