import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="catching-a-faked-photo-with-a-stick-shadow">
      {children}
    </BlogLayout>
  );
}
