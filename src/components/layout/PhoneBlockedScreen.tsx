import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/Button'

/** Ученикам тесты с телефона запрещены — вместо кабинета показываем этот экран. */
export function PhoneBlockedScreen() {
  const { user, signOut } = useAuth()

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-8 pt-safe pb-safe">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 text-center shadow-md">
        <div className="mb-4 text-5xl select-none" aria-hidden="true">💻</div>
        <h1 className="mb-2 text-xl font-bold text-gray-900">Телефоннан кіруге болмайды</h1>
        <p className="mb-6 text-sm text-gray-600">
          Тесттерді компьютерден немесе планшеттен тапсырыңыз.
          {user?.name && <span className="mt-2 block text-gray-400">{user.name}</span>}
        </p>
        <Button variant="secondary" onClick={signOut} className="w-full">
          Шығу
        </Button>
      </div>
    </div>
  )
}
