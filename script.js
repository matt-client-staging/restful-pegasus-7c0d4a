// Rotate the hero photos with a three-second pause and a reveal fade.
const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

// Wait until a photo is ready to paint before revealing or crossfading it.
function waitForImageReady(image) {
  if (!image) return Promise.resolve(false);

  if (typeof image.decode === "function") {
    return image.decode().then(() => true).catch(() => false);
  }

  // Older browsers can fall back to the image's load and error events.
  return new Promise((resolve) => {
    if (image.complete) {
      resolve(image.naturalWidth > 0);
      return;
    }

    image.addEventListener("load", () => resolve(true), { once: true });
    image.addEventListener("error", () => resolve(false), { once: true });
  });
}

// The hours data is shared with any other section that needs to display it.
const clinicHoursConfig = window.NorthernSmiles.clinicHours;
const clinicHours = clinicHoursConfig.weeklySchedule;
const clinicStatus = document.querySelector("#clinic-status");
const clinicHoursLabel = document.querySelector("#clinic-hours");
const clinicClock = new Intl.DateTimeFormat("en-US", {
  timeZone: clinicHoursConfig.timeZone,
  weekday: "long",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

// Convert a schedule time such as "8:00 AM" into minutes since midnight.
function timeToMinutes(timeLabel) {
  const [time, period] = timeLabel.split(" ");
  const [hour, minute] = time.split(":").map(Number);
  const hour24 = (hour % 12) + (period === "PM" ? 12 : 0);

  return hour24 * 60 + minute;
}

function updateClinicHours() {
  const currentParts = Object.fromEntries(
    clinicClock
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value])
  );
  const todayName = currentParts.weekday;
  const todayHours = clinicHours[todayName];
  let isOpen = false;
  let hoursText;

  if (todayHours) {
    const currentHour =
      (Number(currentParts.hour) % 12) +
      (currentParts.dayPeriod === "PM" ? 12 : 0);
    const currentTime = currentHour * 60 + Number(currentParts.minute);

    isOpen =
      currentTime >= timeToMinutes(todayHours.opens) &&
      currentTime < timeToMinutes(todayHours.closes);
    hoursText = `${todayName.toUpperCase()} ${todayHours.opens} – ${todayHours.closes}`;
  } else {
    hoursText = `${todayName.toUpperCase()} — CLOSED`;
  }

  const statusText = isOpen
    ? "WE ARE CURRENTLY OPEN"
    : "WE ARE CURRENTLY CLOSED";

  // Update only changed text so the live status isn't announced repeatedly.
  if (clinicStatus.textContent !== statusText) {
    clinicStatus.textContent = statusText;
  }
  if (clinicHoursLabel.textContent !== hoursText) {
    clinicHoursLabel.textContent = hoursText;
  }
}

function refreshClinicHours() {
  updateClinicHours();

  // Align updates to the next minute so open/closed changes happen on time.
  const untilNextMinute = 60_000 - (Date.now() % 60_000);
  window.setTimeout(refreshClinicHours, untilNextMinute);
}

if (clinicStatus && clinicHoursLabel) {
  refreshClinicHours();

  // Recheck immediately when returning to a tab that may have been paused.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateClinicHours();
  });
}

// Fill the contact section's hours list from the shared schedule.
const contactHoursList = document.querySelector("#contact-hours");

if (contactHoursList) {
  Object.entries(clinicHours).forEach(([dayName, hours]) => {
    const row = document.createElement("div");
    const day = document.createElement("dt");
    const time = document.createElement("dd");

    day.textContent = dayName;
    time.textContent = hours ? `${hours.opens} - ${hours.closes}` : "Closed";
    row.append(day, time);
    contactHoursList.append(row);
  });
}

// Add a class only when animations can run. Without it, all content stays visible.
const entranceElements = Array.from(document.querySelectorAll("[data-entrance]"));

if (
  !prefersReducedMotion &&
  "IntersectionObserver" in window &&
  entranceElements.length > 0
) {
  document.documentElement.classList.add("motion-ready");

  const loadElements = entranceElements.filter((element) =>
    element.hasAttribute("data-entrance-on-load")
  );

  // Reveal the first-view items in a gentle sequence instead of all at once.
  loadElements.forEach((element, index) => {
    element.style.setProperty("--entrance-delay", `${index * 75}ms`);

    const portrait = element.matches(".hero-image-frame")
      ? element.querySelector(".hero-portrait.is-top")
      : null;
    const revealElement = () => {
      window.setTimeout(() => element.classList.add("is-visible"), 40);
    };

    if (portrait) {
      waitForImageReady(portrait).then(revealElement);
    } else {
      revealElement();
    }
  });

  const scrollElements = entranceElements.filter(
    (element) => !element.hasAttribute("data-entrance-on-load")
  );

  // Benefits, news, and testimonials appear as they enter view, then stay visible.
  const entranceObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        observer.unobserve(entry.target);

        const revealElement = () => {
          const siblingEntrances = Array.from(
            entry.target.parentElement.querySelectorAll(
              '[data-entrance]:not([data-entrance-on-load])'
            )
          );
          const staggerIndex = siblingEntrances.indexOf(entry.target);

          entry.target.style.setProperty(
            "--entrance-delay",
            `${staggerIndex * 90}ms`
          );
          entry.target.classList.add("is-visible");
        };

        const newsImage = entry.target.matches(".latest-news-image-frame")
          ? entry.target.querySelector(".latest-news-image")
          : null;

        // Wait for the lazy-loaded photo to decode before revealing its frame.
        if (newsImage) {
          waitForImageReady(newsImage).then(revealElement);
        } else {
          revealElement();
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -36px 0px" }
  );

  scrollElements.forEach((element) => entranceObserver.observe(element));
}

// Rotate the patient quotes and matching background colors every five seconds.
const testimonialSection = document.querySelector(".testimonials");
const testimonialSlides = Array.from(
  document.querySelectorAll(".testimonial-quote")
);

if (testimonialSection && testimonialSlides.length > 1) {
  let activeTestimonial = testimonialSlides.findIndex((slide) =>
    slide.classList.contains("is-active")
  );
  let testimonialTimer = null;
  let testimonialsPaused = false;
  const testimonialToggle = testimonialSection.querySelector(
    ".testimonial-toggle"
  );

  function showTestimonial(slideIndex) {
    testimonialSlides.forEach((slide, index) => {
      const isActive = index === slideIndex;
      slide.classList.toggle("is-active", isActive);
      slide.setAttribute("aria-hidden", String(!isActive));
    });

    testimonialSection.style.backgroundColor =
      testimonialSlides[slideIndex].dataset.background;
    activeTestimonial = slideIndex;
  }

  function stopTestimonialRotation() {
    window.clearTimeout(testimonialTimer);
    testimonialTimer = null;
  }

  function scheduleTestimonialRotation(delay = 5000) {
    stopTestimonialRotation();
    if (document.hidden || testimonialsPaused) return;

    testimonialTimer = window.setTimeout(() => {
      const nextTestimonial = (activeTestimonial + 1) % testimonialSlides.length;
      showTestimonial(nextTestimonial);
      scheduleTestimonialRotation();
    }, delay);
  }

  // Reduced-motion users keep the featured first review without any rotation.
  // Avoid advancing quotes while the visitor is on another browser tab.
  if (!prefersReducedMotion) {
    document.addEventListener("visibilitychange", () =>
      scheduleTestimonialRotation()
    );
    scheduleTestimonialRotation();

    // The button holds the current quote; play moves on after a short beat.
    if (testimonialToggle) {
      testimonialToggle.hidden = false;

      function toggleTestimonialRotation() {
        testimonialsPaused = !testimonialsPaused;
        testimonialToggle.classList.toggle("is-paused", testimonialsPaused);
        testimonialToggle.setAttribute(
          "aria-label",
          testimonialsPaused ? "Play testimonials" : "Pause testimonials"
        );

        if (testimonialsPaused) {
          stopTestimonialRotation();
        } else {
          scheduleTestimonialRotation(1500);
        }
      }

      testimonialSection.addEventListener("click", toggleTestimonialRotation);
    }
  }
}

const heroFrame = document.querySelector(".hero-image-frame");
// The slides wrapper carries the spoken description of the current photo.
const heroSlides = heroFrame?.querySelector(".hero-slides");
const portraits = heroFrame?.querySelectorAll(".hero-portrait");
const slideshowToggle = heroFrame?.querySelector(".slideshow-toggle");

if (heroFrame && heroSlides && portraits?.length === 2) {
  const slides = [
    {
      src: portraits[0].getAttribute("src"),
      description: heroSlides.getAttribute("aria-label"),
    },
    {
      src: "./assets/home_slide_img_2.png",
      description:
        "Three Northern Smiles team members with a dental model and oral health awareness sign",
    },
    {
      src: "./assets/home_slide_img_3.png",
      description: "A child having a dental hygiene visit",
    },
  ];

  if (!prefersReducedMotion) {
    const slideDelay = 3000;
    const fadeDuration = 2000;
    // After pressing play, the next photo starts fading in after a short beat.
    const resumeDelay = 800;
    let currentSlide = 0;
    let isPaused = false;
    let isFading = false;
    let slideTimer = null;
    let topPortrait = portraits[0];
    let underPortrait = portraits[1];
    const slideReadiness = new Map();

    // Cache decoded images, loading a slide only when the slideshow needs it.
    function prepareSlide(slideIndex) {
      const slide = slides[slideIndex];

      if (!slideReadiness.has(slide.src)) {
        const existingImage = Array.from(portraits).find(
          (portrait) => portrait.getAttribute("src") === slide.src
        );
        const image = existingImage || new Image();

        if (!existingImage) image.src = slide.src;

        const readiness = waitForImageReady(image).then((isReady) => {
          if (!isReady) slideReadiness.delete(slide.src);
          return isReady;
        });
        slideReadiness.set(slide.src, readiness);
      }

      return slideReadiness.get(slide.src);
    }

    // Only one countdown to the next photo may exist at a time.
    function scheduleNextSlide(delay) {
      window.clearTimeout(slideTimer);
      slideTimer = null;
      if (isPaused) return;

      slideTimer = window.setTimeout(showNextSlide, delay);
    }

    async function showNextSlide() {
      if (isPaused || isFading) return;

      const nextSlide = (currentSlide + 1) % slides.length;
      const upcomingSlide = (nextSlide + 1) % slides.length;
      const [nextSlideReady, upcomingSlideReady] = await Promise.all([
        waitForImageReady(underPortrait),
        prepareSlide(upcomingSlide),
      ]);

      // Keep the current photo visible and retry if either image isn't ready.
      if (!nextSlideReady || !upcomingSlideReady) {
        scheduleNextSlide(1000);
        return;
      }

      // The visitor may have pressed pause while the images were loading.
      if (isPaused || isFading) return;

      isFading = true;

      // Fade the top photo away to reveal the fully visible photo below.
      topPortrait.classList.add("is-fading-out");
      heroSlides.setAttribute("aria-label", slides[nextSlide].description);

      window.setTimeout(async () => {
        // Reuse the faded photo as the layer beneath the next slide.
        topPortrait.src = slides[upcomingSlide].src;
        await waitForImageReady(topPortrait);
        topPortrait.classList.remove("is-top", "is-fading-out");
        topPortrait.classList.add("is-under");
        underPortrait.classList.remove("is-under");
        underPortrait.classList.add("is-top");

        currentSlide = nextSlide;
        const previousTop = topPortrait;
        topPortrait = underPortrait;
        underPortrait = previousTop;

        // Give the newly revealed photo its full hold time before fading again.
        // Nothing is scheduled if the visitor paused during this fade.
        isFading = false;
        scheduleNextSlide(slideDelay);
      }, fadeDuration);
    }

    // The button holds the current photo; a fade already under way finishes first.
    if (slideshowToggle) {
      slideshowToggle.hidden = false;

      function toggleHeroSlideshow() {
        isPaused = !isPaused;
        slideshowToggle.classList.toggle("is-paused", isPaused);
        slideshowToggle.setAttribute(
          "aria-label",
          isPaused ? "Play photo slideshow" : "Pause photo slideshow"
        );

        if (isPaused) {
          window.clearTimeout(slideTimer);
          slideTimer = null;
        } else if (!isFading) {
          scheduleNextSlide(resumeDelay);
        }
      }

      heroFrame.addEventListener("click", toggleHeroSlideshow);
    }

    // Start the slide timer only after the initial portrait is decoded.
    prepareSlide(currentSlide).then((isReady) => {
      if (isReady) scheduleNextSlide(slideDelay);
    });
  }
}

// Add the compact glass style once the statement banner has scrolled away.
const statementBanner = document.querySelector(".site-header");
const navigation = document.querySelector(".site-navigation");

if (statementBanner && navigation) {
  function updateStickyNavigation() {
    navigation.classList.toggle(
      "is-sticky",
      window.scrollY >= statementBanner.offsetHeight
    );
  }

  window.addEventListener("scroll", updateStickyNavigation, { passive: true });
  window.addEventListener("resize", updateStickyNavigation);
  updateStickyNavigation();
}

const menuButton = document.querySelector(".menu-button");
const siteMenu = document.querySelector("#site-menu");

if (menuButton && siteMenu) {
  const menuScroll = siteMenu.querySelector(".site-menu-scroll");

  menuButton.addEventListener("click", () => {
    siteMenu.showModal();
    menuButton.setAttribute("aria-expanded", "true");
    menuScroll.scrollTop = 0;
    // Establish the offscreen position before starting the entrance transition.
    siteMenu.getBoundingClientRect();
    siteMenu.classList.add("is-open");
  });

  async function closeSiteMenu(destination) {
    if (!siteMenu.classList.contains("is-open")) return;

    siteMenu.classList.remove("is-open");
    // Keep the modal in the top layer until the exit transition finishes.
    await Promise.allSettled(
      siteMenu.getAnimations().map((animation) => animation.finished)
    );
    siteMenu.close();
    menuButton.setAttribute("aria-expanded", "false");

    if (destination) {
      if (window.location.hash === `#${destination.id}`) {
        destination.scrollIntoView();
      } else {
        window.location.hash = destination.id;
      }
      destination.focus({ preventScroll: true });
    }
  }

  siteMenu.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSiteMenu();
  });

  siteMenu.addEventListener("click", (event) => {
    if (event.target.closest("[data-menu-close]")) {
      closeSiteMenu();
      return;
    }

    if (
      event.target === siteMenu &&
      event.clientY >= siteMenu.getBoundingClientRect().bottom
    ) {
      closeSiteMenu();
      return;
    }

    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const destination = document.getElementById(link.hash.slice(1));
    if (!destination) return;

    event.preventDefault();
    closeSiteMenu(destination);
  });
}
