import Image from "next/image";

export default function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`brand-symbol ${className}`.trim()} aria-hidden="true">
      <Image src="/logo-mark.svg" alt="" width={64} height={64} />
    </span>
  );
}
