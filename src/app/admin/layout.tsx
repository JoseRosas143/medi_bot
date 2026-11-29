import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../panel/panel.css';
import './admin.css';

export const metadata: Metadata = {
  title: 'Benson · Administración interna',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="benson-panel benson-operator">{children}</div>;
}
