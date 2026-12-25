import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Loader2 } from "lucide-react";
import { consumePendingRedirect, readPendingRedirect, storePendingRedirect } from "@/lib/authRedirect";

export const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
    const { user, isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return (
            <div className="h-screen w-full flex items-center justify-center bg-depth">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (!isAuthenticated) {
        storePendingRedirect(location);
        return <Navigate to="/signin" state={{ from: location }} replace />;
    }

    const allowBeforeOnboarding =
        location.pathname === '/onboarding' ||
        location.pathname === '/college' ||
        location.pathname.startsWith('/college/tests/');

    if (user && !user.onboarding_completed && !allowBeforeOnboarding) {
        storePendingRedirect(location);
        return <Navigate to="/onboarding" state={{ from: location }} replace />;
    }

    if (location.pathname === '/dashboard') {
        const pending = readPendingRedirect();
        if (pending && pending !== '/dashboard') {
            consumePendingRedirect();
            return <Navigate to={pending} replace />;
        }
    }

    return <>{children}</>;
};
