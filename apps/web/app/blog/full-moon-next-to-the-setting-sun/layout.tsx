import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="full-moon-next-to-the-setting-sun">
      {children}
    </BlogLayout>
  );
}
