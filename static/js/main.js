/* WinG-HMR Project Page Interactions */

document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initVideoSliders();
  initSyncedComparisons();
  initLightbox();
  initBibtexCopy();
  initRerunViewer();
});

/* Full-width video slider (Reprojected Meshes) */
function initVideoSliders() {
  document.querySelectorAll('.video-slider').forEach((slider) => {
    const slides = Array.from(slider.querySelectorAll('.slider-slide'));
    const dots = Array.from(slider.querySelectorAll('.slider-dot'));
    const prevBtn = slider.querySelector('.slider-prev');
    const nextBtn = slider.querySelector('.slider-next');
    if (!slides.length) return;

    let current = 0;

    const goTo = (index) => {
      const next = (index + slides.length) % slides.length;
      if (next === current) return;

      const prevVideo = slides[current].querySelector('video');
      if (prevVideo) prevVideo.pause();

      slides[current].classList.remove('active');
      if (dots[current]) dots[current].classList.remove('active');

      current = next;
      slides[current].classList.add('active');
      if (dots[current]) dots[current].classList.add('active');
    };

    if (prevBtn) prevBtn.addEventListener('click', () => goTo(current - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goTo(current + 1));
    dots.forEach((dot, i) => dot.addEventListener('click', () => goTo(i)));
  });
}

/* Generic tab controller using data-tab-group and data-tab-target */
function initTabs() {
  document.querySelectorAll('[data-tab-group]').forEach((groupEl) => {
    const groupName = groupEl.getAttribute('data-tab-group');
    const buttons = groupEl.querySelectorAll('.tab-btn');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-tab-target');

        buttons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        document
          .querySelectorAll(`[data-tab-panel="${groupName}"]`)
          .forEach((panel) => {
            const isTarget = panel.id === targetId;
            panel.classList.toggle('active', isTarget);

            // Pause videos in hidden panels; autoplay newly shown comparison panel
            if (!isTarget) {
              panel.querySelectorAll('video').forEach((v) => v.pause());
            } else if (panel.classList.contains('sync-comparison-wrapper')) {
              panel.querySelectorAll('video').forEach((v) => {
                if (v.preload === 'none') {
                  v.preload = 'metadata';
                  v.load();
                }
                v.play().catch(() => {});
              });
              const toggleBtn = panel.querySelector('[data-sync-action="toggle"]');
              if (toggleBtn) toggleBtn.textContent = 'Pause All';
            }
          });
      });
    });
  });
}

/* Synchronized playback + click-to-expand focus mode for 3D Comparison */
function initSyncedComparisons() {
  const fmt = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
  };

  const EXPAND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  const COLLAPSE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

  document.querySelectorAll('.sync-comparison-wrapper').forEach((wrapper) => {
    const videos = Array.from(wrapper.querySelectorAll('video'));
    const playPauseBtn = wrapper.querySelector('[data-sync-action="toggle"]');
    const restartBtn = wrapper.querySelector('[data-sync-action="restart"]');
    const scrubber = wrapper.querySelector('[data-sync-scrubber]');
    const timeEl = wrapper.querySelector('[data-sync-time]');
    const speedBtns = wrapper.querySelectorAll('[data-sync-speed]');
    const modeBtns = Array.from(wrapper.querySelectorAll('[data-overlay-mode]'));
    const grid = wrapper.querySelector('.comparison-grid');
    const cards = Array.from(wrapper.querySelectorAll('.comparison-card[data-comp-card]'));

    if (!videos.length) return;
    const master = videos[0];
    let scrubbing = false;

    if (modeBtns.length) {
      modeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const isOverlay = btn.getAttribute('data-overlay-mode') === 'overlay';
          wrapper.classList.toggle('show-overlay', isOverlay);
          modeBtns.forEach((b) =>
            b.classList.toggle('active', b === btn)
          );
        });
      });
    }

    // Click-to-expand focus mode on method cards
    if (grid && cards.length) {
      let focusedCard = cards.find((c) => c.classList.contains('is-focused')) || null;

      const updateFocusUI = () => {
        grid.classList.toggle('has-focus', Boolean(focusedCard));
        cards.forEach((card) => {
          const isFoc = card === focusedCard;
          card.classList.toggle('is-focused', isFoc);
          const trigger = card.querySelector('.comp-card-trigger');
          const pill = card.querySelector('[data-expand-label]');
          if (trigger) trigger.setAttribute('aria-expanded', String(isFoc));
          if (pill) {
            if (isFoc) {
              pill.innerHTML = `${COLLAPSE_ICON}<span class="expand-text">Show All 3</span>`;
            } else if (focusedCard) {
              pill.innerHTML = `${EXPAND_ICON}<span class="expand-text">Focus</span>`;
            } else {
              pill.innerHTML = `${EXPAND_ICON}<span class="expand-text">Expand</span>`;
            }
          }
        });
      };

      const toggleCardFocus = (card) => {
        focusedCard = focusedCard === card ? null : card;
        updateFocusUI();
        if (focusedCard) {
          focusedCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      };

      cards.forEach((card) => {
        const trigger = card.querySelector('.comp-card-trigger');
        if (!trigger) return;
        trigger.addEventListener('click', () => toggleCardFocus(card));
        trigger.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleCardFocus(card);
          }
        });
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && focusedCard && wrapper.classList.contains('active')) {
          focusedCard = null;
          updateFocusUI();
        }
      });
    }

    const getDuration = () => {
      const durs = videos.map((v) => v.duration).filter((d) => Number.isFinite(d) && d > 0);
      return durs.length ? Math.min(...durs) : (master.duration || 10);
    };

    const syncAll = (time) => {
      videos.forEach((v) => {
        const clamped = Number.isFinite(v.duration) ? Math.min(time, Math.max(0, v.duration - 0.02)) : time;
        if (Math.abs(v.currentTime - clamped) > 0.12) {
          v.currentTime = clamped;
        }
      });
    };

    const setPlaying = (play) => {
      videos.forEach((v) => {
        if (play) {
          v.play().catch(() => {});
        } else {
          v.pause();
        }
      });
      if (playPauseBtn) {
        playPauseBtn.textContent = play ? 'Pause All' : 'Play All';
      }
    };

    // Keep scrubber, timestamp, and follower videos locked to master
    master.addEventListener('timeupdate', () => {
      const dur = getDuration();
      if (!Number.isFinite(dur) || dur <= 0) return;
      if (master.currentTime >= dur - 0.05 && !master.paused) {
        videos.forEach((v) => { v.currentTime = 0; });
      }
      if (!scrubbing && scrubber) {
        scrubber.value = String(Math.round((master.currentTime / dur) * 1000));
      }
      if (timeEl) {
        timeEl.textContent = `${fmt(master.currentTime)} / ${fmt(dur)}`;
      }
      if (!master.paused) {
        syncAll(master.currentTime);
      }
    });

    if (scrubber) {
      scrubber.addEventListener('pointerdown', () => { scrubbing = true; });
      scrubber.addEventListener('pointerup', () => { scrubbing = false; });
      scrubber.addEventListener('input', () => {
        const dur = getDuration();
        const target = (parseFloat(scrubber.value) / 1000) * dur;
        videos.forEach((v) => {
          v.currentTime = Number.isFinite(v.duration) ? Math.min(target, Math.max(0, v.duration - 0.02)) : target;
        });
        if (timeEl) {
          timeEl.textContent = `${fmt(target)} / ${fmt(dur)}`;
        }
      });
    }

    if (playPauseBtn) {
      playPauseBtn.addEventListener('click', () => {
        const isPaused = master.paused;
        if (isPaused) syncAll(master.currentTime);
        setPlaying(isPaused);
      });
    }

    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        videos.forEach((v) => {
          v.currentTime = 0;
        });
        setPlaying(true);
      });
    }

    speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rate = parseFloat(btn.getAttribute('data-sync-speed'));
        videos.forEach((v) => {
          v.playbackRate = rate;
        });
        speedBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  });
}

/* Click-to-zoom lightbox for figures */
function initLightbox() {
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  if (!lightbox || !lightboxImg) return;

  document.querySelectorAll('[data-lightbox]').forEach((el) => {
    el.addEventListener('click', () => {
      const img = el.tagName === 'IMG' ? el : el.querySelector('img');
      if (!img) return;
      lightboxImg.src = img.src;
      lightboxImg.alt = img.alt || '';
      lightbox.classList.add('open');
    });
  });

  lightbox.addEventListener('click', () => {
    lightbox.classList.remove('open');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      lightbox.classList.remove('open');
    }
  });
}

/* Copy BibTeX button */
function initBibtexCopy() {
  const btn = document.getElementById('copy-bibtex-btn');
  const code = document.getElementById('bibtex-code');
  if (!btn || !code) return;

  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => {
        btn.textContent = orig;
      }, 1800);
    } catch {
      btn.textContent = 'Select & Copy';
    }
  });
}

/* Rerun Web Viewer embed helper (synced video + 3D inside Rerun)
 * Uses @rerun-io/web-viewer@0.30.1 directly in-page so fetching static/rerun/*.rrd
 * is same-origin (works on both local http.server and GitHub Pages with no CORS/mixed-content issues).
 */
const RERUN_MODULE_URL = 'https://esm.sh/@rerun-io/web-viewer@0.30.1';
const RERUN_SCENES = {
  pool: {
    rrd: 'static/rerun/pool.rrd',
  },
};

function initRerunViewer() {
  const form = document.getElementById('rerun-url-form');
  const input = document.getElementById('rerun-url-input');
  const viewport = document.getElementById('rerun-viewport');
  if (!viewport) return;

  let viewer = null;

  const showStatus = (title, message) => {
    viewport.innerHTML = `<div class="rerun-placeholder"><h3>${title}</h3><p>${message}</p></div>`;
  };

  const loadRrdUrl = async (url) => {
    if (!url) return;
    try {
      if (viewer) {
        try {
          viewer.stop();
        } catch {}
        viewer = null;
      }
      viewport.innerHTML = '';

      const { WebViewer } = await import(RERUN_MODULE_URL);
      viewer = new WebViewer();

      await viewer.start(url, viewport, {
        width: '100%',
        height: '100%',
        hide_welcome_screen: true,
        theme: 'light',
      });
    } catch (err) {
      console.error('Rerun WebViewer failed:', err);
      showStatus(
        'Could not load 3D viewer',
        `Make sure you are serving the site over HTTP(S) (e.g. <code>python3 -m http.server 8765 --directory webpage</code>) and that WebGL/WebGPU is enabled.`
      );
    }
  };

  const tryLoadLocalRrd = async (relativePath) => {
    if (window.location.protocol === 'file:') {
      showStatus(
        'Local server required for 3D viewer',
        'Browsers block loading <code>.rrd</code> files from <code>file://</code>. Run <code>python3 -m http.server 8765 --directory webpage</code> and open <code>http://localhost:8765</code>.'
      );
      return;
    }
    const absoluteUrl = new URL(relativePath, window.location.href).href;
    try {
      const resp = await fetch(absoluteUrl, { method: 'HEAD' });
      if (resp.ok) {
        await loadRrdUrl(absoluteUrl);
      }
    } catch {
      // Keep fallback placeholder if .rrd is not yet present
    }
  };

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      loadRrdUrl(input.value.trim());
    });
  }

  document.querySelectorAll('[data-rerun-scene]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-rerun-scene');
      const scene = RERUN_SCENES[key];
      if (!scene) return;

      document
        .querySelectorAll('[data-rerun-scene]')
        .forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      tryLoadLocalRrd(scene.rrd);
    });
  });

  // Auto-load default scene (.rrd) if available over HTTP(S)
  const defaultRrd = viewport.getAttribute('data-default-rrd');
  if (defaultRrd) {
    tryLoadLocalRrd(defaultRrd);
  }
}
