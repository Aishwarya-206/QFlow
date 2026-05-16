import { type Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/lib/useAuth'
import { AuthHeader } from '@/components/AuthHeader'

export const metadata: Metadata = {
  title: 'Intelligent Queue Management',
  description: 'Seamless token management with priority access and real-time updates',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning={true}>
      <body className="antialiased" suppressHydrationWarning={true}>
        <AuthProvider>
          <AuthHeader />
          {children}
        </AuthProvider>
      </body>
    </html>
  )
}
