import { Atkinson_Hyperlegible_Next, Sofia_Sans_Extra_Condensed } from 'next/font/google';
import './globals.css';

const text = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-text', adjustFontFallback: false });
const big = Sofia_Sans_Extra_Condensed({ subsets: ['latin'], variable: '--font-big' });

export const metadata = { title: 'Agent Desk' };

export default function Layout({ children }) {
  return (
    <html lang="en" className={`${text.variable} ${big.variable}`}>
      <body>{children}</body>
    </html>
  );
}
