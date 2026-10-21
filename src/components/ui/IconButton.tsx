import type { ButtonHTMLAttributes } from 'react'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Обязательная подпись: aria-label + всплывающая подсказка на десктопе. */
  label: string
  variant?: 'ghost' | 'danger' | 'primary'
  size?: 'sm' | 'md'
}

const VARIANTS = {
  ghost: 'text-gray-500 hover:text-gray-900 hover:bg-gray-100',
  danger: 'text-gray-400 hover:text-red-600 hover:bg-red-50',
  primary: 'text-blue-600 hover:text-blue-800 hover:bg-blue-50',
}

// На сенсорных экранах зона касания не меньше 40–44px
const SIZES = {
  sm: 'size-8 pointer-coarse:size-10',
  md: 'size-10 pointer-coarse:size-11',
}

export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-blue-500 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
