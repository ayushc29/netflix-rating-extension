let apiKey = "YOUR_OMDB_KEY";

class NetflixRatingEnhancer {
  constructor() {
    this.observer = null;
    this.processedTitles = new Set();
    this.hoveredCards = new Map();
    this.init();
  }

  init() {
    this.setupObserver();
    this.setupHoverListeners();
  }

  setupObserver() {
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            this.processNewElements(node);
          }
        });
      });
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  setupHoverListeners() {
    document.addEventListener(
      "mouseenter",
      (e) => {
        if (e.target && e.target.closest) {
          const sliderItem = e.target.closest(".slider-item");
          const searchCard = e.target.closest('[data-uia="search-gallery-video-card"]');
          
          if (sliderItem) {
            this.handleCardHover(sliderItem, 'homepage');
          } else if (searchCard) {
            this.handleCardHover(searchCard, 'search');
          }
        }
      },
      true
    );
  }

  processNewElements(element) {
    const modals = [];

    if (element.matches && element.matches(".focus-trap-wrapper")) {
      modals.push(element);
    }

    if (element.querySelectorAll) {
      const foundWrappers = element.querySelectorAll(".focus-trap-wrapper");
      modals.push(...Array.from(foundWrappers));
    }

    modals.forEach((modal) => this.processExpandedModal(modal));
  }

  handleCardHover(cardElement, pageType) {
    let title = null;

    if (pageType === 'homepage') {
      const fallbackText = cardElement.querySelector(".fallback-text");
      if (fallbackText) {
        title = fallbackText.textContent.trim();
      }
    } else if (pageType === 'search') {
      if (cardElement.getAttribute('aria-label')) {
        title = cardElement.getAttribute('aria-label').trim();
      }
      
      if (!title) {
        const imgElement = cardElement.querySelector('img[alt]');
        if (imgElement && imgElement.alt) {
          title = imgElement.alt.trim();
        }
      }
    }

    if (!title) {
      const anyImg = cardElement.querySelector('img[alt]');
      if (anyImg && anyImg.alt) {
        title = anyImg.alt.trim();
      }
    }

    if (!title) return;

    const cardId = this.getCardId(cardElement);
    this.hoveredCards.set(cardId, {
      title: title,
      timestamp: Date.now(),
      pageType: pageType
    });

    this.hoveredCards.set('global_latest', {
      title: title,
      timestamp: Date.now(),
      pageType: pageType
    });

    const cutoffTime = Date.now() - 8000;
    for (const [key, value] of this.hoveredCards) {
      if (key !== 'global_latest' && value.timestamp < cutoffTime) {
        this.hoveredCards.delete(key);
      }
    }
  }

  processExpandedModal(modal) {
    let latestHover = null;
    let latestTime = 0;

    if (this.hoveredCards.has('global_latest')) {
      const latest = this.hoveredCards.get('global_latest');
      if (Date.now() - latest.timestamp < 3000) {
        latestHover = latest;
      }
    }

    if (!latestHover) {
      for (const [cardId, hoverData] of this.hoveredCards) {
        if (cardId !== 'global_latest' && hoverData.timestamp > latestTime) {
          latestTime = hoverData.timestamp;
          latestHover = hoverData;
        }
      }
    }

    if (!latestHover) return;

    const title = latestHover.title;
    const titleKey = `${title}`;

    if (this.processedTitles.has(titleKey)) return;
    this.processedTitles.add(titleKey);

    setTimeout(() => {
      this.processedTitles.delete(titleKey);
    }, 2000);

    this.tryAddRatingsWithRetry(modal, title, 0);
  }

  async tryAddRatingsWithRetry(modal, title, attemptCount) {
    const maxAttempts = 5;
    const delay = attemptCount * 200;

    if (delay > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    const containerSelectors = [
      '[data-uia="previewModal--metadatAndControls"]',
      '.previewModal--metadatAndControls-container',
      '.previewModal--metadatAndControls',
      '.previewModal--info-container',
      '.previewModal--info',
    ];

    let controlsContainer = null;
    for (const selector of containerSelectors) {
      controlsContainer = modal.querySelector(selector);
      if (controlsContainer) {
        const hasButtons = controlsContainer.querySelector('.buttonControls--container');
        if (hasButtons) {
          this.addRatings(title, controlsContainer);
          return;
        }
      }
    }

    if (attemptCount < maxAttempts - 1) {
      this.tryAddRatingsWithRetry(modal, title, attemptCount + 1);
    }
  }

  getCardId(element) {
    return element.id || element.className + Date.now();
  }

  async addRatings(title, container) {
    if (container.querySelector(".netflix-ratings-container")) return;

    const loadingElement = this.createLoadingElement();
    const buttonContainer = container.querySelector(".buttonControls--container");

    if (buttonContainer) {
      buttonContainer.parentNode.insertBefore(
        loadingElement,
        buttonContainer.nextSibling
      );
    } else {
      container.appendChild(loadingElement);
    }

    try {
      const movieData = await this.fetchMovieData(title);
      loadingElement.remove();

      if (movieData && movieData.Response === "True") {
        const ratingsElement = this.createRatingsElement(movieData);

        if (buttonContainer) {
          buttonContainer.parentNode.insertBefore(
            ratingsElement,
            buttonContainer.nextSibling
          );
        } else {
          container.appendChild(ratingsElement);
        }
      } else {
        const noDataElement = this.createNoDataElement();
        if (buttonContainer) {
          buttonContainer.parentNode.insertBefore(
            noDataElement,
            buttonContainer.nextSibling
          );
        } else {
          container.appendChild(noDataElement);
        }
      }
    } catch (error) {
      loadingElement.remove();
      const errorElement = this.createErrorElement();
      if (buttonContainer) {
        buttonContainer.parentNode.insertBefore(
          errorElement,
          buttonContainer.nextSibling
        );
      } else {
        container.appendChild(errorElement);
      }
    }
  }

  async fetchMovieData(title) {
    const cleanTitle = title.trim();
    const encodedTitle = encodeURIComponent(cleanTitle);
    const url = `https://www.omdbapi.com/?t=${encodedTitle}&apikey=${apiKey}`;

    const response = await fetch(url);
    return await response.json();
  }

  createLoadingElement() {
    const loading = document.createElement("div");
    loading.className = "netflix-ratings-container netflix-ratings-loading";
    loading.innerHTML = `<div class="rating-loading">Loading ratings...</div>`;
    return loading;
  }

  createNoDataElement() {
    const container = document.createElement("div");
    container.className = "netflix-ratings-container";
    container.innerHTML = `<div class="rating-no-data">No ratings available</div>`;
    return container;
  }

  createErrorElement() {
    const container = document.createElement("div");
    container.className = "netflix-ratings-container";
    container.innerHTML = `<div class="rating-error">Error loading ratings</div>`;
    return container;
  }

  createRatingsElement(movieData) {
    const container = document.createElement("div");
    container.className = "netflix-ratings-container";

    const imdbRating =
      movieData.imdbRating && movieData.imdbRating !== "N/A"
        ? movieData.imdbRating
        : null;

    let rtRating = null;
    if (movieData.Ratings) {
      const rtData = movieData.Ratings.find(
        (rating) => rating.Source === "Rotten Tomatoes"
      );
      rtRating = rtData ? rtData.Value : null;
    }

    let ratingsHTML = "";

    if (imdbRating) {
      ratingsHTML += `
        <div class="rating-item imdb-rating">
          <svg class="rating-icon imdb-icon" viewBox="0 0 64 32" width="20" height="10">
            <rect width="64" height="32" rx="4" fill="#f5c518"/>
            <text x="32" y="22" text-anchor="middle" fill="#000000" font-size="14" font-weight="bold" font-family="Arial, sans-serif">IMDb</text>
          </svg>
          <span class="rating-value">${imdbRating}</span>
        </div>
      `;
    }

    if (rtRating) {
      ratingsHTML += `
        <div class="rating-item rt-rating">
          <svg class="rating-icon rt-icon" viewBox="0 0 20 20" width="16" height="16">
            <circle cx="10" cy="10" r="10" fill="#fa320a"/>
            <g fill="#00ac13">
              <path d="M8 4c1 0 2 .5 2.5 1.5L12 8l1.5-2.5C14 4.5 15 4 16 4c.5 0 1 .2 1.3.5l-1.8 2.5 1.8 2.5c-.3.3-.8.5-1.3.5-1 0-2-.5-2.5-1.5L12 6 10.5 8.5C10 9.5 9 10 8 10c-.5 0-1-.2-1.3-.5l1.8-2.5L6.7 4.5C7 4.2 7.5 4 8 4z"/>
              <ellipse cx="10" cy="13" rx="5" ry="3" fill="#00ac13"/>
            </g>
          </svg>
          <span class="rating-value">${rtRating}</span>
        </div>
      `;
    }

    if (!imdbRating && !rtRating) {
      ratingsHTML = `<div class="rating-no-data">No ratings available</div>`;
    }

    container.innerHTML = ratingsHTML;
    return container;
  }

  destroy() {
    if (this.observer) {
      this.observer.disconnect();
    }
  }
}

let netflixRatingEnhancer;

function initExtension() {
  if (netflixRatingEnhancer) {
    netflixRatingEnhancer.destroy();
  }
  netflixRatingEnhancer = new NetflixRatingEnhancer();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initExtension);
} else {
  initExtension();
}

let lastUrl = location.href;
new MutationObserver(() => {
  const url = location.href;
  if (url !== lastUrl) {
    lastUrl = url;
    setTimeout(initExtension, 1000);
  }
}).observe(document, { subtree: true, childList: true });