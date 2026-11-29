import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './panel.css';

export const metadata: Metadata = {
  title: 'Benson · Panel de clínica',
  robots: { index: false, follow: false },
};

export default function PanelLayout({ children }: { children: ReactNode }) {
  return <div className="benson-panel">{children}</div>;
}
