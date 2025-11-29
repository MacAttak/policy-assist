import { SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import Link from 'next/link';

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">NSW DoE Policy Assistant</h1>
        <div className="flex gap-2 items-center">
          <ThemeToggle />
          <SignedOut>
            <SignInButton mode="modal">
              <Button>Sign In</Button>
            </SignInButton>
          </SignedOut>
          <SignedIn>
            <div className="flex gap-2 items-center">
              <Link href="/chat">
                <Button variant="outline">Go to Chat</Button>
              </Link>
              <UserButton />
            </div>
          </SignedIn>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-2xl text-center space-y-6">
          <h2 className="text-4xl font-bold">Policy Library Chatbot</h2>
          <p className="text-xl text-muted-foreground">
            Get accurate, cited answers to your NSW Department of Education
            policy questions. Every response includes references to the source
            policy documents.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-8">
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Accurate Retrieval</h3>
              <p className="text-sm text-muted-foreground">
                AI-powered search across the policy library with relevance
                grading
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Mandatory Citations</h3>
              <p className="text-sm text-muted-foreground">
                Every answer includes references to source policy documents
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Grounding Verification</h3>
              <p className="text-sm text-muted-foreground">
                Responses are verified against source documents to prevent
                hallucination
              </p>
            </div>
          </div>

          <div className="pt-6">
            <SignedOut>
              <SignInButton mode="modal">
                <Button size="lg">Get Started</Button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <Link href="/chat">
                <Button size="lg">Start Chatting</Button>
              </Link>
            </SignedIn>
          </div>

          <p className="text-xs text-muted-foreground mt-8">
            This is a prototype demonstration. For official policy guidance,
            please consult the NSW Department of Education Policy Library
            directly.
          </p>
        </div>
      </main>
    </div>
  );
}
