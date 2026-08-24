type IconProps = { children: string }

export function Icon({ children }: IconProps) {
  return <span className="text-[17px] leading-none" aria-hidden="true">{children}</span>
}
