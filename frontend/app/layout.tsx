import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
    title: "Helcuz • MLBB Organizer",
    description: "Tournament operations",
    manifest: "/manifest.json",
    appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "Helcuz"
    }
};

export const viewport: Viewport = {
    themeColor: "#090d18"
};

export default function Layout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body>
                {children}
                {/*<script
                    dangerouslySetInnerHTML={{
                        __html: `
                        if ('serviceWorker' in navigator) {
                            window.addEventListener('load', function () {
                                navigator.serviceWorker
                                    .register('/sw.js', { updateViaCache: 'none' })
                                    .then(function (registration) {
                                        return registration.update();
                                    })
                                    .catch(function () {});
                            });
                        }
                        `
                    }}
                />*/}
            </body>
        </html>
    );
}
