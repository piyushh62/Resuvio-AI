import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrowserRouter } from "react-router-dom";
import { Suspense } from "react";
import { AnimatedRoutes } from "./components/AnimatedRoutes";

const App = () => (
  <TooltipProvider>
    <Toaster />
    <Sonner />
    <BrowserRouter>
      <Suspense fallback={<p className="p-8 text-center" role="status">Loading page…</p>}>
        <AnimatedRoutes />
      </Suspense>
    </BrowserRouter>
  </TooltipProvider>
);

export default App;
