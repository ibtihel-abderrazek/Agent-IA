import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Service Client – Gestion des Commandes',
  description: 'Assistant IA de gestion des commandes',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
