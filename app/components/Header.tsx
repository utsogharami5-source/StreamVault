"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Server, Tv } from "lucide-react";

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const isFtpPage = pathname === "/ftp";

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 10);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-500 ${scrolled
          ? "bg-black/50 backdrop-blur-3xl border-b border-white/[0.08] shadow-xl shadow-black/30"
          : "bg-transparent"
        }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-20 sm:h-24">
          {/* Logo & Brand */}
          <Link href="/">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              className="flex items-center gap-3 sm:gap-4.5 cursor-pointer group"
            >
              <div className="relative w-11 h-11 sm:w-13 sm:h-13 rounded-[13px] overflow-hidden border border-white/15 group-hover:border-primary/40 shadow-lg shadow-black/50 bg-white/5 flex-shrink-0 transition-colors">
                <Image
                  src="/logo.png"
                  alt="StreamVault Logo"
                  fill
                  sizes="(max-width: 640px) 44px, 52px"
                  className="object-cover group-hover:scale-105 transition-transform"
                  priority
                />
              </div>
              <div className="flex flex-col justify-center">
                <div className="flex items-baseline gap-0.5">
                  <span className="text-xl sm:text-2.5xl font-extrabold tracking-tight text-white">
                    Stream
                  </span>
                  <span className="text-xl sm:text-2.5xl font-extrabold tracking-tight gradient-text font-black">
                    Vault
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[10px] text-zinc-400 font-semibold tracking-wide select-none">
                    By Utso Gharami
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                </div>
              </div>
            </motion.div>
          </Link>

          {/* Right side navigation / FTP Server Button */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="flex items-center"
          >
            <Link
              href={isFtpPage ? "/" : "/ftp"}
              className="flex items-center gap-2 px-4 py-2 sm:px-5 sm:py-2.5 rounded-full border border-white/10 hover:border-primary bg-white/5 hover:bg-primary/15 text-white font-bold text-xs sm:text-sm transition-all duration-300 hover:shadow-lg active:scale-95 cursor-pointer"
            >
              {isFtpPage ? (
                <>
                  <Tv size={14} className="text-primary animate-pulse" />
                  <span>Watch Live TV</span>
                </>
              ) : (
                <>
                  <Server size={14} className="text-primary" />
                  <span>FTP Servers</span>
                </>
              )}
            </Link>
          </motion.div>
        </div>
      </div>
    </header>
  );
}
