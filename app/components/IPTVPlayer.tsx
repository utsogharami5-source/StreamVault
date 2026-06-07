"use client";

import Image from "next/image";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Hls from "hls.js";
import { motion, AnimatePresence } from "motion/react";
import {
  Tv,
  Play,
  Pause,
  Link,
  Check,
  Radio,
  Trash2,
  Upload,
  Search,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCw,
  RefreshCw,
  FileText,
  AlertCircle,
  ShieldAlert,
  PictureInPicture,
  ChevronsLeft,
  ChevronsRight
} from "lucide-react";
import { FaGithub, FaTelegram, FaFacebook, FaYoutube } from "react-icons/fa6";

interface Channel {
  id: string;
  name: string;
  logo: string;
  group: string;
  url: string;
}

interface Playlist {
  id: string;
  name: string;
  type: "default" | "upload" | "url";
  url?: string;
  channels: Channel[];
}

const getPlayableUrl = (url: string) => {
  if (url && url.startsWith("http://")) {
    return `/api/iptv/proxy?url=${encodeURIComponent(url)}`;
  }
  return url;
};

export default function IPTVPlayer() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [displayCount, setDisplayCount] = useState(80);

  // Playlist Management States
  const [playlists, setPlaylists] = useState<Playlist[]>([
    { id: "default", name: "Default TV", type: "default", channels: [] },
  ]);
  const [activePlaylistId, setActivePlaylistId] = useState<string>("default");

  // Custom playlist loading states
  const [playlistTab, setPlaylistTab] = useState<"browse" | "manage">("browse");
  const [importUrl, setImportUrl] = useState("");
  const [playlistName, setPlaylistName] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [playerStatus, setPlayerStatus] = useState<
    "idle" | "loading" | "playing" | "error"
  >("idle");

  const videoRef = useRef<HTMLVideoElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const [retryKey, setRetryKey] = useState(0);

  // Custom Player controls states
  const [isPaused, setIsPaused] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isFullscreenRef = useRef(false);
  const [isPip, setIsPip] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmuteCleanupRef = useRef<(() => void) | null>(null);

  const hlsRef = useRef<Hls | null>(null);
  const userMutedRef = useRef(false);
  const isMutedRef = useRef(isMuted);
  const volumeRef = useRef(volume);
  const loadedUrlRef = useRef<string | null>(null);
  const [viewerCount, setViewerCount] = useState<number | null>(null);

  useEffect(() => {
    // Generate or retrieve session ID from sessionStorage
    const getOrCreateSessionId = (): string => {
      if (typeof window === "undefined") return "";
      let id = sessionStorage.getItem("iptv_viewer_session_id");
      if (!id) {
        id = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        sessionStorage.setItem("iptv_viewer_session_id", id);
      }
      return id;
    };

    const sessionId = getOrCreateSessionId();

    const sendHeartbeat = async () => {
      try {
        const response = await fetch("/api/iptv/viewers", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ sessionId }),
        });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.count === "number") {
            setViewerCount(data.count);
          }
        }
      } catch (error) {
        console.error("Failed to send heartbeat:", error);
      }
    };

    // Send initial heartbeat
    sendHeartbeat();

    // Send heartbeat every 15 seconds
    const interval = setInterval(sendHeartbeat, 15000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    isMutedRef.current = isMuted;
    // Sync muted state imperatively instead of via React prop to avoid video re-renders
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  // YouTube-like Double Tap Seek State
  const [activeSeekIndicator, setActiveSeekIndicator] = useState<{
    side: "left" | "right";
    visible: boolean;
  }>({ side: "left", visible: false });
  const seekIndicatorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const clickTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetControlsTimeout = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  const setupUnmuteOnInteraction = useCallback(() => {
    if (unmuteCleanupRef.current) {
      unmuteCleanupRef.current();
    }

    const unmute = () => {
      const v = videoRef.current;
      if (v && v.muted) {
        v.muted = false;
        setIsMuted(false);
        if (v.volume === 0) {
          v.volume = 1.0;
          setVolume(1.0);
        }
      }
      cleanup();
    };

    const cleanup = () => {
      document.removeEventListener("click", unmute);
      document.removeEventListener("touchstart", unmute);
      document.removeEventListener("keydown", unmute);
      unmuteCleanupRef.current = null;
    };

    document.addEventListener("click", unmute);
    document.addEventListener("touchstart", unmute);
    document.addEventListener("keydown", unmute);
    unmuteCleanupRef.current = cleanup;
  }, []);

  // Auto-hide controls after 3s if video is playing
  useEffect(() => {
    const timeout = setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused) {
        setShowControls(false);
      }
    }, 3000);
    controlsTimeoutRef.current = timeout;
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      if (clickTimeoutRef.current) {
        clearTimeout(clickTimeoutRef.current);
      }
      if (unmuteCleanupRef.current) {
        unmuteCleanupRef.current();
      }
    };
  }, []);



  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = !!document.fullscreenElement;
      isFullscreenRef.current = isFs;

      // Notify BackgroundScene to pause/resume animation
      window.dispatchEvent(new CustomEvent("iptv-fullscreen", { detail: { isFullscreen: isFs } }));

      // Batch state updates
      setIsFullscreen(isFs);
      if (!isFs) {
        // Delay orientation unlock to avoid layout thrashing during exit animation
        setTimeout(() => {
          try {
            const orientation = window.screen?.orientation as ScreenOrientation & {
              lock?: (orientation: string) => Promise<void>;
              unlock?: () => void;
            };
            if (orientation && typeof orientation.unlock === "function") {
              orientation.unlock();
            }
          } catch {
            // orientation.unlock() not supported
          }
        }, 150);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);



  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => setIsPaused(false);
    const handlePause = () => setIsPaused(true);
    const handleVolumeChange = () => {
      setIsMuted(video.muted);
      setVolume(video.volume);
    };

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("volumechange", handleVolumeChange);

    setIsPaused(video.paused);
    setIsMuted(video.muted);
    setVolume(video.volume);

    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("volumechange", handleVolumeChange);
    };
  }, [selectedChannel, retryKey]);

  const handlePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.muted && !userMutedRef.current) {
        video.muted = false;
        setIsMuted(false);
        if (video.volume === 0) {
          video.volume = 1.0;
          setVolume(1.0);
        }
      }
      video.play().catch((err) => {
        if (err.name !== "AbortError") {
          console.warn("Play failed:", err);
        }
      });
    } else {
      video.pause();
    }
    resetControlsTimeout();
  };

  const handleMuteUnmute = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted) {
      video.muted = false;
      userMutedRef.current = false;
      if (video.volume === 0) {
        video.volume = 1.0;
        setVolume(1.0);
      }
    } else {
      video.muted = true;
      userMutedRef.current = true;
    }
    resetControlsTimeout();
  };

  const handleVolumeChangeSlider = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const video = videoRef.current;
    if (!video) return;
    const newVol = parseFloat(e.target.value);
    video.volume = newVol;
    setVolume(newVol);
    if (newVol > 0) {
      video.muted = false;
      userMutedRef.current = false;
    } else {
      video.muted = true;
      userMutedRef.current = true;
    }
    resetControlsTimeout();
  };



  const handleFullscreen = () => {
    const container = playerContainerRef.current;
    const video = videoRef.current;
    if (!container) return;

    // iOS Safari: use video.webkitEnterFullscreen() since div.requestFullscreen() is unsupported
    const videoEl = video as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitExitFullscreen?: () => void;
    };
    if (
      !document.fullscreenElement &&
      !container.requestFullscreen &&
      videoEl?.webkitEnterFullscreen
    ) {
      videoEl.webkitEnterFullscreen();
      resetControlsTimeout();
      return;
    }

    if (!document.fullscreenElement) {
      container
        .requestFullscreen()
        .then(() => {
          // Delay orientation lock to let browser finish fullscreen animation
          setTimeout(() => {
            try {
              const orientation = window.screen?.orientation as ScreenOrientation & {
                lock?: (orientation: string) => Promise<void>;
                unlock?: () => void;
              };
              if (orientation && typeof orientation.lock === "function") {
                orientation
                  .lock("landscape")
                  .catch(() => { /* orientation lock not supported */ });
              }
            } catch {
              // orientation API not available
            }
          }, 300);
        })
        .catch((err) => console.warn("Fullscreen request failed:", err));
    } else {
      document
        .exitFullscreen()
        .catch((err) => console.warn("Exit fullscreen failed:", err));
    }
    resetControlsTimeout();
  };

  const handleSeek = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;

    try {
      const seekable = video.seekable;
      let newTime = video.currentTime + seconds;

      if (seekable && seekable.length > 0) {
        const start = seekable.start(0);
        const end = seekable.end(seekable.length - 1);
        if (newTime < start) newTime = start;
        if (newTime > end) newTime = end;
      } else if (video.duration) {
        if (newTime < 0) newTime = 0;
        if (newTime > video.duration) newTime = video.duration;
      }

      video.currentTime = newTime;
    } catch (err) {
      console.warn("Seeking failed:", err);
    }
    resetControlsTimeout();
  };

  // Sync isPip state with video element events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleEnterPip = () => setIsPip(true);
    const handleLeavePip = () => setIsPip(false);

    video.addEventListener("enterpictureinpicture", handleEnterPip);
    video.addEventListener("leavepictureinpicture", handleLeavePip);

    return () => {
      video.removeEventListener("enterpictureinpicture", handleEnterPip);
      video.removeEventListener("leavepictureinpicture", handleLeavePip);
    };
  }, [selectedChannel, retryKey]);

  const handlePip = async () => {
    const video = videoRef.current;
    if (!video) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch (err) {
      console.warn("Failed to toggle Picture-in-Picture:", err);
    }
    resetControlsTimeout();
  };

  const isPipSupported =
    typeof document !== "undefined" && document.pictureInPictureEnabled;

  const handlePlayerClick = (e: React.MouseEvent) => {
    if (
      (e.target as HTMLElement).closest(".player-controls") ||
      (e.target as HTMLElement).closest(".desktop-seek-btn")
    ) {
      return;
    }

    const video = videoRef.current;
    if (video && (video.muted || video.volume === 0)) {
      video.muted = false;
      setIsMuted(false);
      if (video.volume === 0) {
        video.volume = 1.0;
        setVolume(1.0);
      }
      resetControlsTimeout();
      return;
    }

    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
      return;
    }

    clickTimeoutRef.current = setTimeout(() => {
      handlePlayPause();
      clickTimeoutRef.current = null;
    }, 200);
  };

  const handlePlayerDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest(".player-controls") ||
      (e.target as HTMLElement).closest(".desktop-seek-btn")
    ) {
      return;
    }

    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }

    const container = playerContainerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const isLeft = clickX < width / 2;

    handleSeek(isLeft ? -10 : 10);

    if (seekIndicatorTimeoutRef.current) {
      clearTimeout(seekIndicatorTimeoutRef.current);
    }
    setActiveSeekIndicator({
      side: isLeft ? "left" : "right",
      visible: true,
    });

    seekIndicatorTimeoutRef.current = setTimeout(() => {
      setActiveSeekIndicator((prev) => ({ ...prev, visible: false }));
    }, 650);
  };

  const handleMouseMove = () => {
    resetControlsTimeout();
  };

  // Hydrate playlists from localStorage on client-side mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem("iptv_saved_playlists");
      const savedActiveId = localStorage.getItem("iptv_active_playlist_id");

      if (saved) {
        const parsedSaved = JSON.parse(saved) as Playlist[];
        const customPlaylists = parsedSaved.filter(p => p.id !== "default");

        setTimeout(() => {
          setPlaylists(prev => [
            prev[0], // Keep default
            ...customPlaylists
          ]);
        }, 0);
      }

      if (savedActiveId) {
        setTimeout(() => {
          setActivePlaylistId(savedActiveId);
        }, 0);
      }
    } catch (e) {
      console.error("Failed to load playlists from localStorage:", e);
    }
  }, []);

  // Save custom playlists to localStorage whenever they change
  useEffect(() => {
    if (playlists.length <= 1 && playlists[0].channels.length === 0) return;
    try {
      const customPlaylists = playlists.filter(p => p.id !== "default");
      localStorage.setItem("iptv_saved_playlists", JSON.stringify(customPlaylists));
    } catch (e) {
      console.error("Failed to save playlists to localStorage:", e);
    }
  }, [playlists]);

  // Sync activePlaylistId to localStorage
  useEffect(() => {
    if (activePlaylistId) {
      localStorage.setItem("iptv_active_playlist_id", activePlaylistId);
    }
  }, [activePlaylistId]);

  // --- IndexedDB Cache Helpers for channels.json ---
  const openCacheDB = useCallback((): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("iptv-cache", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("channels")) {
          db.createObjectStore("channels");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }, []);

  const getCachedChannels = useCallback(async (): Promise<{ channels: Channel[]; hash: string } | null> => {
    try {
      const db = await openCacheDB();
      return new Promise((resolve) => {
        const tx = db.transaction("channels", "readonly");
        const store = tx.objectStore("channels");
        const req = store.get("cached-data");
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }, [openCacheDB]);

  const setCachedChannels = useCallback(async (channels: Channel[], hash: string) => {
    try {
      const db = await openCacheDB();
      const tx = db.transaction("channels", "readwrite");
      const store = tx.objectStore("channels");
      store.put({ channels, hash }, "cached-data");
    } catch (e) {
      console.warn("Failed to cache channels in IndexedDB:", e);
    }
  }, [openCacheDB]);

  // 1. Fetch channel metadata with IndexedDB cache + SHA-256 hash validation
  useEffect(() => {
    async function loadChannels() {
      try {
        setLoading(true);

        // Step 1: Check IndexedDB for cached channels
        const cached = await getCachedChannels();

        if (cached && cached.channels.length > 0) {
          // Show cached data immediately for instant UI
          setPlaylists(prev =>
            prev.map(p => p.id === "default" ? { ...p, channels: cached.channels } : p)
          );
          setLoading(false);

          // Step 2: Fetch only the hash to check for updates (~80 bytes)
          try {
            const hashResponse = await fetch("/api/iptv/channels/hash");
            if (hashResponse.ok) {
              const { hash: serverHash } = await hashResponse.json();
              if (serverHash === cached.hash) {
                // Hash matches — cache is fresh, no re-download needed
                return;
              }
            }
          } catch {
            // Hash check failed — fall through to full fetch
          }

          // Step 3: Hash mismatch or check failed — re-download full data
          setLoading(true);
        }

        // Step 4: Full fetch (first load or cache invalidated)
        const response = await fetch("/api/iptv/channels");
        if (!response.ok) {
          throw new Error(`Failed to load channels (Status ${response.status})`);
        }
        const data = await response.json();
        const serverHash = response.headers.get("X-Channels-Hash") || "";

        setPlaylists(prev => {
          return prev.map(p => {
            if (p.id === "default") {
              return { ...p, channels: data };
            }
            return p;
          });
        });

        // Store in IndexedDB for next load
        if (serverHash) {
          await setCachedChannels(data, serverHash);
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : "Failed to load channel list. Please try again.";
        console.error("Error fetching channels:", err);
        setError(message);
      } finally {
        setLoading(false);
      }
    }
    loadChannels();
  }, [getCachedChannels, setCachedChannels]);

  // Sync active playlist channels to standard list representation
  useEffect(() => {
    const currentPlaylist = playlists.find(p => p.id === activePlaylistId);
    if (currentPlaylist) {
      const selectedChannelId = selectedChannel?.id;
      const selectedChannelUrl = selectedChannel?.url;

      setTimeout(() => {
        setChannels(currentPlaylist.channels);
        if (currentPlaylist.channels.length > 0) {
          const alreadySelected = currentPlaylist.channels.find(
            c => c.id === selectedChannelId || c.url === selectedChannelUrl
          );
          if (!alreadySelected) {
            const defaultChan = currentPlaylist.channels.find(
              (c: Channel) =>
                c.name.toLowerCase().includes("t sports") ||
                c.name.toLowerCase().includes("t-sports")
            );
            setSelectedChannel(defaultChan || currentPlaylist.channels[0]);
          }
        } else {
          setSelectedChannel(null);
        }
      }, 0);
    }
  }, [activePlaylistId, playlists, selectedChannel?.id, selectedChannel?.url]);

  // M3U & JSON Parsing Helpers
  const parseM3U = (text: string): Channel[] => {
    const lines = text.split(/\r?\n/);
    const parsedChannels: Channel[] = [];
    let currentChannel: Partial<Channel> = {};

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (line.startsWith("#EXTINF:")) {
        currentChannel = {};

        const logoMatch = line.match(/(?:tvg-logo|logo)="([^"]+)"/i);
        if (logoMatch) currentChannel.logo = logoMatch[1];

        const groupMatch = line.match(/(?:group-title|tvg-group|group)="([^"]+)"/i);
        if (groupMatch) currentChannel.group = groupMatch[1];

        const commaIndex = line.lastIndexOf(",");
        if (commaIndex !== -1) {
          currentChannel.name = line.substring(commaIndex + 1).trim();
        }
      } else if (
        line.startsWith("http://") ||
        line.startsWith("https://") ||
        (line && !line.startsWith("#"))
      ) {
        if (currentChannel.name || line.includes("index.m3u8") || line.includes(".m3u8") || line.includes(".mp4")) {
          currentChannel.url = line;
          if (!currentChannel.name) {
            const parts = line.split("/");
            currentChannel.name = parts[parts.length - 1] || "Channel " + (parsedChannels.length + 1);
          }
          currentChannel.id = `custom-ch-${parsedChannels.length}-${Date.now()}`;
          if (!currentChannel.group) currentChannel.group = "Custom";
          if (!currentChannel.logo) currentChannel.logo = "";

          parsedChannels.push(currentChannel as Channel);
        }
        currentChannel = {};
      }
    }

    return parsedChannels;
  };

  interface RawChannelInput {
    id?: string;
    name?: string;
    title?: string;
    logo?: string;
    logoUrl?: string;
    image?: string;
    group?: string;
    category?: string;
    url?: string;
    streamUrl?: string;
    link?: string;
  }

  const parseJSON = (text: string): Channel[] => {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : data.channels || data.items || [];
    if (!Array.isArray(list)) {
      throw new Error("Invalid playlist JSON format. Expected an array of channels.");
    }
    return list.map((ch: RawChannelInput, idx: number) => {
      const url = ch.url || ch.streamUrl || ch.link;
      if (!url) throw new Error(`Channel at index ${idx} is missing a streaming URL ('url')`);
      return {
        id: ch.id || `custom-json-${idx}-${Date.now()}`,
        name: ch.name || ch.title || `Channel ${idx + 1}`,
        logo: ch.logo || ch.logoUrl || ch.image || "",
        group: ch.group || ch.category || "Custom",
        url: url,
      };
    });
  };

  // Custom playlist handlers
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportError(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        let parsed: Channel[] = [];

        if (file.name.endsWith(".json")) {
          parsed = parseJSON(text);
        } else {
          parsed = parseM3U(text);
        }

        if (parsed.length === 0) {
          throw new Error("No channels could be parsed from this file.");
        }

        const name = file.name.replace(/\.[^/.]+$/, "");
        const newPlaylist: Playlist = {
          id: `playlist-${Date.now()}`,
          name: name,
          type: "upload",
          channels: parsed,
        };

        setPlaylists(prev => [...prev, newPlaylist]);
        setActivePlaylistId(newPlaylist.id);
        setPlaylistTab("browse");
        if (fileInputRef.current) fileInputRef.current.value = "";
      } catch (err) {
        setImportError(
          err instanceof Error
            ? err.message
            : "Failed to parse file. Ensure it is a valid M3U or JSON playlist."
        );
      }
    };
    reader.onerror = () => {
      setImportError("Error reading file.");
    };
    reader.readAsText(file);
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl) return;

    setIsImporting(true);
    setImportError(null);

    try {
      const proxiedUrl = `/api/iptv/proxy?url=${encodeURIComponent(importUrl.trim())}`;
      const res = await fetch(proxiedUrl);
      if (!res.ok) {
        throw new Error(`Failed to fetch from URL (Status ${res.status})`);
      }

      const text = await res.text();
      let parsed: Channel[] = [];

      const trimmedText = text.trim();
      if (trimmedText.startsWith("[") || trimmedText.startsWith("{")) {
        parsed = parseJSON(text);
      } else {
        parsed = parseM3U(text);
      }

      if (parsed.length === 0) {
        throw new Error("No channels could be parsed from this URL.");
      }

      let name = playlistName.trim();
      if (!name) {
        try {
          const urlObj = new URL(importUrl);
          name = urlObj.hostname + urlObj.pathname.substring(urlObj.pathname.lastIndexOf("/"));
          name = name.replace(/\.[^/.]+$/, "");
        } catch {
          name = "Imported URL Playlist";
        }
      }

      const newPlaylist: Playlist = {
        id: `playlist-${Date.now()}`,
        name: name,
        type: "url",
        url: importUrl,
        channels: parsed,
      };

      setPlaylists(prev => [...prev, newPlaylist]);
      setActivePlaylistId(newPlaylist.id);
      setImportUrl("");
      setPlaylistName("");
      setPlaylistTab("browse");
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : "Failed to import from URL. Please check the link or CORS policy."
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeletePlaylist = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (id === "default") return;

    setPlaylists(prev => {
      const updated = prev.filter(p => p.id !== id);
      if (activePlaylistId === id) {
        setActivePlaylistId("default");
      }
      return updated;
    });
  };

  // 2. Initialize Hls.js/Native player and load stream
  const initializeStream = useCallback(
    (chan: Channel, isUserClick: boolean) => {
      const video = videoRef.current;
      if (!video) return;

      setPlayerStatus("loading");
      loadedUrlRef.current = chan.url;

      if (isUserClick) {
        if (!userMutedRef.current) {
          video.muted = false;
          setIsMuted(false);
          if (video.volume === 0) {
            video.volume = 1.0;
            setVolume(1.0);
          }
        } else {
          video.muted = true;
          setIsMuted(true);
        }
      } else {
        video.volume = volumeRef.current;
        video.muted = isMutedRef.current;
      }

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 0,
          startLevel: -1,
        });
        hlsRef.current = hls;
        hls.attachMedia(video);
        const playableUrl = getPlayableUrl(chan.url);
        hls.loadSource(playableUrl);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!video.paused) {
            setPlayerStatus("playing");
            setIsPaused(false);
            return;
          }

          video
            .play()
            .then(() => {
              setPlayerStatus("playing");
              setIsPaused(false);
            })
            .catch((err) => {
              if (err.name === "NotAllowedError") {
                video.muted = true;
                setIsMuted(true);
                video
                  .play()
                  .then(() => {
                    setPlayerStatus("playing");
                    setIsPaused(false);
                    setupUnmuteOnInteraction();
                  })
                  .catch((playErr) => {
                    if (playErr.name !== "AbortError") {
                      console.error("Muted autoplay failed:", playErr);
                    }
                    setPlayerStatus("playing");
                    setIsPaused(true);
                  });
              } else {
                if (err.name !== "AbortError") {
                  console.warn("Play failed:", err);
                }
                setPlayerStatus("playing");
                setIsPaused(video.paused);
              }
            });
        });

        hls.on(Hls.Events.ERROR, (_event: string, data: { fatal: boolean; type: string }) => {
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.warn(
                  "Fatal HLS network error, attempting to recover..."
                );
                hls.startLoad();
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.warn(
                  "Fatal HLS media error, attempting to recover..."
                );
                hls.recoverMediaError();
                break;
              default:
                console.error("Fatal unrecoverable HLS error:", data);
                setPlayerStatus("error");
                break;
            }
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        const playableUrl = getPlayableUrl(chan.url);
        video.src = playableUrl;

        const onLoadedMetadata = () => {
          if (!video.paused) {
            setPlayerStatus("playing");
            setIsPaused(false);
            return;
          }

          video
            .play()
            .then(() => {
              setPlayerStatus("playing");
              setIsPaused(false);
            })
            .catch((err) => {
              if (err.name === "NotAllowedError") {
                video.muted = true;
                setIsMuted(true);
                video
                  .play()
                  .then(() => {
                    setPlayerStatus("playing");
                    setIsPaused(false);
                    setupUnmuteOnInteraction();
                  })
                  .catch((playErr) => {
                    if (playErr.name !== "AbortError") {
                      console.error("Native muted autoplay failed:", playErr);
                    }
                    setPlayerStatus("playing");
                    setIsPaused(true);
                  });
              } else {
                if (err.name !== "AbortError") {
                  console.warn("Native play failed:", err);
                }
                setPlayerStatus("playing");
                setIsPaused(video.paused);
              }
            });
        };

        const onError = (e: Event) => {
          console.error("Native video player error:", e);
          setPlayerStatus("error");
        };

        video.addEventListener("loadedmetadata", onLoadedMetadata, {
          once: true,
        });
        video.addEventListener("error", onError, { once: true });
      } else {
        setError("Your browser does not support HLS stream playback.");
        setPlayerStatus("error");
      }

      if (isUserClick) {
        video.play().catch((err) => {
          if (err.name !== "AbortError") {
            console.warn("Synchronous play gesture registered:", err);
          }
        });
      }
    },
    [setupUnmuteOnInteraction]
  );

  // 3. Play stream when a channel is selected or retryKey changes
  useEffect(() => {
    if (!selectedChannel) return;

    if (loadedUrlRef.current !== selectedChannel.url) {
      initializeStream(selectedChannel, false);
    }
  }, [selectedChannel, retryKey, initializeStream]);

  // Clean up Hls and video elements on component unmount
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (video) {
        video.src = "";
      }
      if (unmuteCleanupRef.current) {
        unmuteCleanupRef.current();
      }
      loadedUrlRef.current = null;
    };
  }, []);

  const handleReload = () => {
    loadedUrlRef.current = null;
    setRetryKey((prev) => prev + 1);
  };

  const handleChannelSelect = useCallback(
    (chan: Channel) => {
      setSelectedChannel(chan);
      initializeStream(chan, true);

      if (window.innerWidth < 1024 && playerWrapperRef.current) {
        setTimeout(() => {
          playerWrapperRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 100);
      }
    },
    [initializeStream]
  );

  const categories = useMemo(() => [
    "All",
    ...Array.from(new Set(channels.map((c) => c.group))),
  ], [channels]);

  const filteredChannels = useMemo(() => channels.filter((c) => {
    const matchesCategory =
      selectedCategory === "All" || c.group === selectedCategory;
    const matchesSearch = c.name
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  }), [channels, selectedCategory, searchQuery]);

  const visibleChannels = useMemo(() => filteredChannels.slice(0, displayCount), [filteredChannels, displayCount]);
  const hasMore = displayCount < filteredChannels.length;

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  };

  return (
    <div className="flex-1 min-h-0 w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 text-white flex flex-col">
      {error ? (
        <div className="flex-1 flex items-center justify-center py-12">
          <div className="glass-card p-12 text-center space-y-6 border border-rose-500/20 max-w-2xl mx-auto rounded-3xl bg-rose-500/5">
            <ShieldAlert className="text-rose-500 mx-auto" size={48} />
            <h3 className="text-2xl font-bold">Something went wrong</h3>
            <p className="text-zinc-300 font-medium">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-3 bg-primary hover:bg-primary-dark font-bold rounded-2xl transition-all shadow-lg shadow-primary/20 cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="flex-1 flex flex-col-reverse md:flex-row gap-4 md:gap-6 pb-4 md:pb-6 overflow-hidden animate-pulse">
          {/* Left Column Skeleton: Sidebar */}
          <div className="w-full md:w-[350px] flex-1 min-h-0 flex flex-col glass-card p-3 md:p-4 overflow-hidden md:h-full gap-4">
            <div className="flex bg-white/5 p-1 rounded-full border border-white/5 w-full gap-2">
              <div className="h-7 bg-white/10 rounded-full w-1/2" />
              <div className="h-7 bg-white/5 rounded-full w-1/2" />
            </div>
            <div className="h-10 bg-white/5 rounded-full w-full" />
            <div className="flex gap-2 overflow-x-auto pb-1.5 no-scrollbar">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-7 bg-white/5 rounded-full w-16 flex-shrink-0" />
              ))}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto pt-3">
              <div className="grid grid-cols-1 gap-2.5">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.02] border border-white/5">
                    <div className="w-8 h-8 rounded-xl bg-white/10 shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2 w-1/3 bg-white/10 rounded" />
                      <div className="h-3 w-2/3 bg-white/10 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column Skeleton: Player */}
          <div className="w-full md:flex-1 shrink-0 flex flex-col gap-3 md:gap-4 overflow-hidden md:h-full">
            <div className="aspect-video md:aspect-auto md:flex-1 bg-white/[0.01] border border-white/5 rounded-[24px] flex items-center justify-center min-h-[200px] md:min-h-0">
              <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center">
                <Radio size={24} className="text-white/20 animate-pulse" />
              </div>
            </div>
            <div className="glass-card p-4 flex items-center justify-between gap-4 bg-white/[0.01] w-full shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 shrink-0" />
                <div className="space-y-1.5">
                  <div className="h-3 bg-white/10 rounded w-16" />
                  <div className="h-4 bg-white/10 rounded w-32" />
                </div>
              </div>
              <div className="w-20 h-7 bg-white/10 rounded-full" />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col-reverse md:flex-row gap-4 md:gap-6 pb-4 md:pb-6 overflow-hidden">
          {/* Left Column: Sidebar */}
          <div className="w-full md:w-[350px] flex-1 min-h-0 flex flex-col glass-card p-3 md:p-4 overflow-hidden md:h-full">
            {/* Tab selector */}
            <div className="flex items-center bg-zinc-900/80 p-0.5 rounded-full border border-white/[0.06] w-full shadow-inner mb-3">
              <button
                onClick={() => setPlaylistTab("browse")}
                className={`flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 flex-1 cursor-pointer ${playlistTab === "browse"
                    ? "bg-white/15 text-white border border-white/[0.08] shadow-sm"
                    : "text-zinc-400 hover:text-white"
                  }`}
              >
                <Tv size={13} />
                <span className="whitespace-nowrap">Browse Channels</span>
              </button>
              <button
                onClick={() => setPlaylistTab("manage")}
                className={`flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 flex-1 cursor-pointer ${playlistTab === "manage"
                    ? "bg-white/15 text-white border border-white/[0.08] shadow-sm"
                    : "text-zinc-400 hover:text-white"
                  }`}
              >
                <Upload size={13} />
                <span className="whitespace-nowrap">Manager</span>
              </button>
            </div>

            {playlistTab === "browse" ? (
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* Search box */}
                <div className="relative flex items-center bg-white/[0.04] border border-white/[0.06] focus-within:border-primary/50 rounded-full p-1.5 pl-3 transition-colors mb-3">
                  <Search className="text-zinc-400 mr-2" size={14} />
                  <input
                    type="text"
                    placeholder="Search live TV..."
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setDisplayCount(80); }}
                    className="flex-1 bg-transparent border-none outline-none py-1 px-2 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>

                {/* Categories */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar mb-2 border-b border-white/5 shrink-0">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => { setSelectedCategory(cat); setDisplayCount(80); }}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${selectedCategory === cat
                          ? "bg-primary border-primary text-white shadow-md shadow-primary/15"
                          : "bg-white/[0.04] border-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.08]"
                        }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Channels List */}
                <div className="flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar">
                  {filteredChannels.length === 0 ? (
                    <div className="text-center py-12 text-zinc-400 text-sm font-medium">
                      No channels found match your filters.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {visibleChannels.map((chan) => {
                        const isSelected = selectedChannel?.id === chan.id;
                        return (
                          <button
                            key={chan.id}
                            onClick={() => handleChannelSelect(chan)}
                            className={`w-full flex items-center gap-2.5 p-2 rounded-2xl border text-left transition-all group cursor-pointer ${isSelected
                                ? "bg-primary/10 border-primary text-primary"
                                : "bg-white/[0.01] border-white/[0.04] text-white hover:bg-white/[0.04] hover:border-white/10"
                              }`}
                          >
                            {chan.logo ? (
                              <Image
                                src={chan.logo}
                                alt={chan.name}
                                width={36}
                                height={36}
                                onError={(e) => {
                                  (e.currentTarget as HTMLElement).style.display = "none";
                                }}
                                className="w-8 h-8 object-contain rounded-xl bg-white/5 p-0.5 border border-white/10 group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-white/5 to-white/10 flex items-center justify-center font-bold text-[10px] border border-white/10 text-zinc-300 group-hover:text-white transition-colors shrink-0">
                                {getInitials(chan.name)}
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              <p className={`text-[9px] font-bold uppercase tracking-wider ${isSelected ? "text-primary/75" : "text-zinc-500"}`}>
                                {chan.group}
                              </p>
                              <p className="text-xs font-bold truncate">
                                {chan.name}
                              </p>
                            </div>

                            {isSelected && (
                              <Play size={11} className="fill-primary text-primary animate-pulse shrink-0" />
                            )}
                          </button>
                        );
                      })}

                      {hasMore && (
                        <div className="flex justify-center pt-2 pb-1">
                          <button
                            onClick={() => setDisplayCount(prev => prev + 80)}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.05] text-[11px] font-bold text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-all cursor-pointer"
                          >
                            <ChevronsRight size={12} className="rotate-90" />
                            <span>Load More ({filteredChannels.length - displayCount})</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto pr-1 space-y-4 custom-scrollbar text-left min-h-0">
                {/* Playlist actions */}
                <div className="space-y-4">
                  {/* URL Import */}
                  <form onSubmit={handleUrlImport} className="glass-card p-4 border border-white/5 rounded-2xl bg-white/[0.01] flex flex-col gap-3 hover:border-primary/20 transition-colors">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                        <Link size={15} />
                      </div>
                      <h4 className="font-bold text-xs">Load from URL</h4>
                    </div>
                    <div className="space-y-2">
                      <input
                        type="text"
                        placeholder="Playlist Name"
                        value={playlistName}
                        onChange={(e) => setPlaylistName(e.target.value)}
                        className="w-full bg-white/5 border border-white/5 focus-within:border-primary/40 rounded-xl py-2 px-3 text-xs text-white placeholder:text-zinc-500 outline-none transition-colors"
                      />
                      <input
                        type="url"
                        placeholder="https://example.com/playlist.m3u"
                        value={importUrl}
                        onChange={(e) => setImportUrl(e.target.value)}
                        required
                        className="w-full bg-white/5 border border-white/5 focus-within:border-primary/40 rounded-xl py-2 px-3 text-xs text-white placeholder:text-zinc-500 outline-none transition-colors"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isImporting}
                      className="w-full flex items-center justify-center gap-1.5 py-2 px-4 bg-primary hover:bg-primary/95 text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {isImporting ? (
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <Check size={12} />
                          <span>Import Playlist</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* File Upload */}
                  <div className="glass-card p-4 border border-white/5 rounded-2xl bg-white/[0.01] flex flex-col justify-between hover:border-primary/20 transition-colors">
                    <div className="mb-2">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                          <Upload size={15} />
                        </div>
                        <h4 className="font-bold text-xs">Upload Playlist File</h4>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-normal">
                        Upload local .m3u, .m3u8, or .json playlist files.
                      </p>
                    </div>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      accept=".m3u,.m3u8,.json"
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-1.5 py-2 px-4 bg-white/5 hover:bg-white/10 text-white border border-white/10 hover:border-white/20 text-xs font-bold rounded-xl transition-all cursor-pointer"
                    >
                      <Upload size={12} />
                      <span>Choose M3U or JSON File</span>
                    </button>
                  </div>

                  {importError && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <span>{importError}</span>
                    </div>
                  )}

                  {/* Playlists List */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-xs text-zinc-400 uppercase tracking-wider">Playlists</h4>
                    <div className="flex flex-col gap-1.5">
                      {playlists.map((pl) => {
                        const isActive = pl.id === activePlaylistId;
                        return (
                          <div
                            key={pl.id}
                            onClick={() => {
                              setActivePlaylistId(pl.id);
                              setPlaylistTab("browse");
                            }}
                            className={`flex items-center justify-between p-3 rounded-2xl border text-left transition-all cursor-pointer group/item ${isActive
                                ? "bg-primary/10 border-primary text-primary"
                                : "bg-white/[0.01] border-white/[0.04] text-white hover:bg-white/[0.04] hover:border-white/10"
                              }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className={`p-2 rounded-lg border shrink-0 ${isActive ? "bg-primary/20 border-primary/20" : "bg-white/5 border-white/10"}`}>
                                {pl.type === "default" ? (
                                  <Tv size={13} />
                                ) : pl.type === "url" ? (
                                  <Link size={13} />
                                ) : (
                                  <FileText size={13} />
                                )}
                              </div>
                              <div className="min-w-0">
                                <h5 className="font-bold text-xs truncate pr-1">{pl.name}</h5>
                                <p className="text-[9px] text-zinc-500 font-semibold uppercase tracking-wider">
                                  {pl.channels.length} Ch • {pl.type === "default" ? "Built-in" : pl.type === "url" ? "URL" : "File"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isActive && (
                                <span className="p-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                                  <Check size={10} className="stroke-[3]" />
                                </span>
                              )}
                              {pl.id !== "default" && (
                                <button
                                  onClick={(e) => handleDeletePlaylist(pl.id, e)}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all opacity-0 group-hover/item:opacity-100 focus:opacity-100 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Total channels count stats */}
                  <div className="glass-card p-4 border border-white/5 rounded-2xl bg-white/[0.01] flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                      <Tv size={16} className="animate-pulse" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[9px] uppercase font-bold tracking-wider text-zinc-500 truncate">Total Channels</p>
                      <h3 className="text-sm font-bold text-emerald-400 truncate">{channels.length} Channels</h3>
                    </div>
                  </div>

                  {/* Developer Info Card */}
                  <div className="glass-card p-4 border border-white/5 rounded-2xl bg-white/[0.01] flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <div className="relative w-9 h-9 rounded-full overflow-hidden border border-white/15 shadow-md">
                          <Image
                            src="https://github.com/utsogharami5-source.png"
                            alt="Utso Gharami"
                            width={36}
                            height={36}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-black z-10 animate-pulse" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xs font-black text-white leading-tight truncate">Utso Gharami</h3>
                        <a
                          href="https://github.com/utsogharami5-source"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 mt-1 text-[10px] text-zinc-400 hover:text-white transition-colors"
                        >
                          <FaGithub size={10} />
                          <span className="truncate">utsogharami5-source</span>
                        </a>
                      </div>
                    </div>
                    <p className="text-[10px] leading-normal text-zinc-400 font-medium">
                      Watch premium streams. Configured and designed by <span className="text-primary font-bold">Utso Gharami</span>.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Player & Active Info */}
          <div className="w-full md:flex-1 shrink-0 md:shrink flex flex-col gap-3 md:gap-4 overflow-hidden md:h-full">
            {/* Player container */}
            <div
              ref={playerWrapperRef}
              className="aspect-video md:aspect-auto md:flex-1 min-h-0 relative shrink-0 md:shrink"
            >
              <div
                ref={playerContainerRef}
                onMouseMove={handleMouseMove}
                onClick={handlePlayerClick}
                onDoubleClick={handlePlayerDoubleClick}
                className={`bg-black shadow-2xl group transition-[width,height] duration-200 ${isFullscreen
                    ? "relative w-full h-full bg-black"
                    : "relative w-full h-full rounded-[24px] overflow-hidden bg-black border border-white/5"
                  } ${showControls ? "cursor-default" : "cursor-none"}`}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-contain bg-black cursor-pointer"
                />

                {/* Tap to Unmute Overlay */}
                {playerStatus === "playing" && isMuted && (
                  <div
                    className="absolute top-4 right-4 z-30 pointer-events-auto cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMuteUnmute();
                    }}
                  >
                    <motion.div
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 hover:bg-black/90 text-white border border-white/10 shadow-lg backdrop-blur-md"
                    >
                      <VolumeX size={14} className="text-primary animate-pulse" />
                      <span className="text-[10px] font-bold tracking-wider">TAP TO UNMUTE</span>
                    </motion.div>
                  </div>
                )}

                {/* Play Button Overlay */}
                {playerStatus === "playing" && isPaused && (
                  <div
                    className="absolute inset-0 flex items-center justify-center bg-black/35 z-10 cursor-pointer transition-colors hover:bg-black/50"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayPause();
                    }}
                  >
                    <motion.div
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.95 }}
                      className="h-16 w-16 rounded-full bg-primary/95 text-white flex items-center justify-center shadow-lg shadow-primary/30 border border-white/10"
                    >
                      <Play size={24} className="fill-white translate-x-0.5" />
                    </motion.div>
                  </div>
                )}

                {/* Double click indicator overlay */}
                <AnimatePresence>
                  {activeSeekIndicator.visible && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`absolute inset-y-0 w-1/3 flex items-center justify-center pointer-events-none z-30 bg-white/5 ${activeSeekIndicator.side === "left"
                          ? "left-0 rounded-r-full"
                          : "right-0 rounded-l-full"
                        }`}
                    >
                      {activeSeekIndicator.side === "left" ? (
                        <motion.div
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1.1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          className="flex flex-col items-center gap-1 text-white bg-black/60 px-4 py-3 rounded-full backdrop-blur-md border border-white/10"
                        >
                          <ChevronsLeft className="h-5 w-5 text-primary animate-pulse" />
                          <span className="text-[10px] font-black tracking-widest">-10s</span>
                        </motion.div>
                      ) : (
                        <motion.div
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1.1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          className="flex flex-col items-center gap-1 text-white bg-black/60 px-4 py-3 rounded-full backdrop-blur-md border border-white/10"
                        >
                          <ChevronsRight className="h-5 w-5 text-primary animate-pulse" />
                          <span className="text-[10px] font-black tracking-widest">+10s</span>
                        </motion.div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Loader Overlay */}
                {playerStatus === "loading" && (
                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-4 z-10">
                    <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-semibold tracking-wider text-primary animate-pulse">
                      FETCHING IPTV LIVE STREAM...
                    </span>
                  </div>
                )}

                {/* Error Overlay */}
                {playerStatus === "error" && (
                  <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center gap-4 z-10 px-6 text-center">
                    <ShieldAlert className="text-rose-500" size={36} />
                    <span className="text-sm font-bold text-white">Stream Currently Unavailable</span>
                    <span className="text-[11px] text-zinc-400 max-w-xs leading-normal">
                      This live TV link might be offline, or blocked by the broadcaster.
                    </span>
                    <button
                      onClick={handleReload}
                      className="flex items-center gap-1.5 px-4 py-2 bg-white/10 hover:bg-white/20 text-xs font-bold rounded-xl border border-white/10 transition-colors cursor-pointer"
                    >
                      <RefreshCw size={11} />
                      <span>Try Reconnecting</span>
                    </button>
                  </div>
                )}

                {/* Idle Overlay */}
                {playerStatus === "idle" && (
                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-4 z-10">
                    <Radio size={36} className="text-zinc-500 animate-pulse" />
                    <span className="text-xs text-zinc-400 font-medium">Select a channel to start streaming</span>
                  </div>
                )}

                {/* Custom Controls Bar */}
                {playerStatus === "playing" && (
                  <div
                    className={`player-controls absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/90 via-black/40 to-transparent flex items-center justify-between transition-all duration-300 z-20 ${showControls
                        ? "opacity-100 translate-y-0"
                        : "opacity-0 translate-y-2 pointer-events-none"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handlePlayPause}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer"
                      >
                        {isPaused ? <Play size={16} className="fill-white" /> : <Pause size={16} className="fill-white" />}
                      </button>
                      <div className="flex items-center gap-1.5 group/volume">
                        <button
                          onClick={handleMuteUnmute}
                          className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer"
                        >
                          {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                        </button>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={isMuted ? 0 : volume}
                          onChange={handleVolumeChangeSlider}
                          className="w-16 h-1 rounded-lg appearance-none cursor-pointer outline-none transition-all"
                          style={{
                            background: `linear-gradient(to right, #0a84ff 0%, #0a84ff ${(isMuted ? 0 : volume) * 100}%, rgba(255, 255, 255, 0.2) ${(isMuted ? 0 : volume) * 100}%, rgba(255, 255, 255, 0.2) 100%)`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1 bg-rose-600/90 text-white font-bold text-[8px] tracking-wider uppercase px-2 py-0.5 rounded border border-rose-500/30 animate-pulse select-none">
                      <span className="h-1 w-1 rounded-full bg-white"></span>
                      <span>LIVE</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isPipSupported && (
                        <button
                          onClick={handlePip}
                          className={`p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer ${isPip ? "text-primary bg-white/10" : ""}`}
                          title="Picture in Picture"
                        >
                          <PictureInPicture size={16} />
                        </button>
                      )}
                      <button
                        onClick={handleReload}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer"
                        title="Reload Stream"
                      >
                        <RotateCw size={16} />
                      </button>
                      <button
                        onClick={handleFullscreen}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer"
                      >
                        {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Now Playing Bottom Bar */}
            <div className="glass-card p-4 flex items-center justify-between gap-4 bg-white/[0.01] w-full shrink-0">
              {selectedChannel ? (
                <div className="flex items-center gap-3 text-left min-w-0">
                  {selectedChannel.logo ? (
                    <Image
                      src={selectedChannel.logo}
                      alt={selectedChannel.name}
                      width={44}
                      height={44}
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = "none";
                      }}
                      className="w-9 h-9 object-contain rounded-xl bg-white/5 p-0.5 border border-white/10 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary/30 to-violet-500/30 flex items-center justify-center font-bold text-xs text-primary border border-primary/20 flex-shrink-0">
                      {getInitials(selectedChannel.name)}
                    </div>
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="text-sm font-bold truncate">{selectedChannel.name}</h2>
                    <span className="text-[8px] uppercase font-bold tracking-widest text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20 block w-fit">
                      {selectedChannel.group}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 text-left min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                    <Tv size={16} />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="text-sm font-bold text-zinc-300">Select a Channel</h2>
                    <span className="text-[8px] uppercase font-bold tracking-widest text-zinc-500">Choose from the list on the left</span>
                  </div>
                </div>
              )}

              {/* Status and watchers */}
              <div className="flex items-center gap-2">
                {viewerCount !== null && (
                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.03] border border-white/[0.05] text-[10px] text-zinc-400 select-none">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse shrink-0" />
                    <span className="text-white font-bold whitespace-nowrap">{viewerCount} Watchers</span>
                  </div>
                )}
                {selectedChannel && (
                  <div className="flex items-center gap-1 bg-rose-600/90 text-white font-bold text-[9px] tracking-wider px-2.5 py-1 rounded-full border border-rose-500/30 animate-pulse select-none shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-white"></span>
                    <span>LIVE</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
