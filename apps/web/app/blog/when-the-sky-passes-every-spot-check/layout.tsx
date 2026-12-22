import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="when-the-sky-passes-every-spot-check">
      {children}
    </BlogLayout>
  );
}
