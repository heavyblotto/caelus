import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="checking-ancient-annals-against-the-sky">
      {children}
    </BlogLayout>
  );
}
