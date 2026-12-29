/**
 * The mark: a numbered tag from a hostel's key rack, its hole at the top.
 * One colour each for tag and hole, so it works at any size.
 */
export function KeyTag({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 32" className={className}>
      <path
        fillRule="evenodd"
        d="M12 1c1.3 0 2.5.5 3.4 1.4l5.2 5.2A4.8 4.8 0 0 1 22 11v15.2A4.8 4.8 0 0 1 17.2 31H6.8A4.8 4.8 0 0 1 2 26.200V11c0-1.300.5-2.500 1.400-3.400l5.200-5.200A4.800 4.800 0 0 1 12 1Zm0 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z"
        className="fill-amber-400"
      />
      <path
        d="M8 15.500v10M16 15.500v10M8 20.500h8"
        className="stroke-brand-900"
        strokeWidth="2.600"
        fill="none"
      />
    </svg>
  );
}
