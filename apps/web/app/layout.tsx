import "./style.css";
export const metadata = { title: "Forma · AI 网页工作室" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
