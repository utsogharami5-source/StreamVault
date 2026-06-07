"use client";

import React from "react";

export default function BackgroundScene() {
  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        zIndex: 0,
        backgroundColor: "#000000",
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {/* Siri / iOS 18 Abstract Fluid Mesh Gradient Background */}
      
      {/* Orb 1: iOS System Blue / Indigo */}
      <div
        className="siri-orb-1"
        style={{
          position: "absolute",
          top: "15%",
          left: "20%",
          width: "50vw",
          height: "50vw",
          maxWidth: "550px",
          maxHeight: "550px",
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(10, 132, 255, 0.22) 0%, rgba(94, 92, 230, 0.08) 50%, transparent 100%)",
          filter: "blur(110px)",
          willChange: "transform",
        }}
      />

      {/* Orb 2: iOS System Pink / Purple */}
      <div
        className="siri-orb-2"
        style={{
          position: "absolute",
          bottom: "10%",
          right: "15%",
          width: "55vw",
          height: "55vw",
          maxWidth: "600px",
          maxHeight: "600px",
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(191, 90, 242, 0.18) 0%, rgba(255, 45, 85, 0.08) 60%, transparent 100%)",
          filter: "blur(130px)",
          willChange: "transform",
        }}
      />

      {/* Orb 3: iOS System Orange / Teal Accent */}
      <div
        className="siri-orb-3"
        style={{
          position: "absolute",
          top: "45%",
          right: "45%",
          width: "40vw",
          height: "40vw",
          maxWidth: "450px",
          maxHeight: "450px",
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(255, 159, 10, 0.1) 0%, rgba(48, 209, 88, 0.04) 50%, transparent 100%)",
          filter: "blur(100px)",
          willChange: "transform",
        }}
      />

      {/* Ambient noise / texture overlay for organic iOS display vibe */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.02,
          backgroundImage: `radial-gradient(rgba(255, 255, 255, 0.15) 1px, transparent 0), radial-gradient(rgba(255, 255, 255, 0.15) 1px, transparent 0)`,
          backgroundSize: "20px 20px",
          backgroundPosition: "0 0, 10px 10px",
        }}
      />
    </div>
  );
}
