"use client";

import BackgroundScene from "./components/BackgroundScene";
import Header from "./components/Header";
import IPTVPlayer from "./components/IPTVPlayer";

export default function Home() {
  return (
    <main className="relative h-screen w-screen overflow-hidden flex flex-col bg-black">
      <BackgroundScene />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col">
        <Header />
        <div className="flex-1 min-h-0 flex flex-col">
          <IPTVPlayer />
        </div>
      </div>
    </main>
  );
}
