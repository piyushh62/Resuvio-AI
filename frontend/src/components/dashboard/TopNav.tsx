import { BellIcon, Search, User, Settings, LogOut, HelpCircle, Sun, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

export function TopNav() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [hasNotifications] = useState(true);
  const navigate = useNavigate();
  const accountButton = useRef<HTMLButtonElement>(null);
  const [panel, setPanel] = useState<"profile" | "settings">("profile");
  const [panelOpen, setPanelOpen] = useState(false);
  const openPanel = (next: "profile" | "settings") => {
    setPanel(next);
    setPanelOpen(true);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  // Format initials from email or name
  const getInitials = () => {
    if (user?.displayName) {
      return user.displayName.split(' ').map(name => name[0]).join('').toUpperCase();
    } else if (user?.email) {
      return user.email.substring(0, 2).toUpperCase();
    }
    return 'U';
  };

  // Format user display name or email
  const getDisplayName = () => {
    if (user?.displayName) {
      return user.displayName;
    } else if (user?.email) {
      return user.email.split('@')[0];
    }
    return 'User';
  };

  return (
    <header className="border-b border-border/40 bg-background/50 backdrop-blur-md h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-4">
        <SidebarTrigger className="p-1.5 sm:p-2 rounded-md hover:bg-primary/5 hover:text-primary transition-colors" />
        <div className="relative w-full max-w-[180px] sm:max-w-[240px] md:max-w-[260px] hidden sm:block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search..."
            className="w-full text-sm pl-9 py-2 rounded-full border border-border/50 bg-muted/30 focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/50 transition-all duration-300 shadow-sm"
          />
        </div>
      </div>
      
      <div className="flex items-center gap-1.5 sm:gap-3">
        <div className="hidden md:block">
          <Button variant="outline" size="sm" className="gap-2 text-foreground border-border">
            <HelpCircle className="h-4 w-4" />
            <span>Help</span>
          </Button>
        </div>
        



        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button ref={accountButton} aria-label="Account menu" variant="ghost" className="relative gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 pr-2 sm:pr-4 rounded-full hover:bg-accent">
              <Avatar className="h-7 w-7 sm:h-8 sm:w-8 border border-border">
                <AvatarImage src={user?.photoURL || ''} />
                <AvatarFallback className="bg-secondary text-foreground font-medium text-xs sm:text-sm">{getInitials()}</AvatarFallback>
              </Avatar>
              <span className="hidden md:block font-medium text-sm text-foreground">{getDisplayName()}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48 sm:w-56" align="end" forceMount>
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">{getDisplayName()}</p>
                <p className="text-xs leading-none text-muted-foreground">
                  {user?.email}
                </p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openPanel("profile")} className="flex items-center cursor-pointer text-sm">
              <User className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>My Profile</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openPanel("settings")} className="flex items-center cursor-pointer text-sm">
              <Settings className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem 
              className="flex items-center cursor-pointer text-destructive focus:text-destructive text-sm" 
              onClick={handleLogout}
            >
              <LogOut className="mr-2 h-4 w-4" />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Dialog open={panelOpen} onOpenChange={setPanelOpen}>
          <DialogContent
            className="w-[calc(100%-2rem)] max-w-sm rounded-xl"
            onCloseAutoFocus={event => {
              event.preventDefault();
              accountButton.current?.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>{panel === "profile" ? "My Profile" : "Settings"}</DialogTitle>
              <DialogDescription>
                {panel === "profile" ? "Your signed-in account" : "Appearance is saved on this device."}
              </DialogDescription>
            </DialogHeader>
            {panel === "profile" ? (
              <dl className="space-y-2 text-sm [overflow-wrap:anywhere]">
                <div><dt className="text-muted-foreground">Display name</dt><dd>{user?.displayName || "Not set"}</dd></div>
                <div><dt className="text-muted-foreground">Email</dt><dd>{user?.email || "Not set"}</dd></div>
              </dl>
            ) : (
              <Button variant="outline" onClick={toggleTheme}>
                {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              </Button>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </header>
  );
}
