// Every button handler on the homepage (openDownloads, openCredits,
// openSpoilerLog, openFeatures, openSkyboxTesting, openActionGuide,
// openRandomizerActionGuide, etc.) starts with an unguarded call to
// wsnd.play(...) before doing anything else - including the code that
// actually shows the next page. wsnd.load() (called later, inside
// window.onload) loads the audio files asynchronously, so there's a
// window right after the page loads where wsnd hasn't finished
// initializing yet. If a button is clicked during that window,
// wsnd.play() throws, and because nothing catches it, the rest of the
// handler (the part that actually opens the page) never runs - the
// button silently does nothing. Flipping the Light/Dark switch doesn't
// fix anything by itself; it just costs enough time for wsnd to finish
// loading in the background, so the *next* click you make happens to
// land after the race is over. Wrapping wsnd.play() here - once, right
// after wsnd.min.js defines it - means a slow/failed sound can never
// again take the rest of a click handler down with it.
(function protectWsndPlay() {
    // wsnd.min.js builds an AudioContext at load time. If the browser has
    // no Web Audio support (or blocks it), that constructor throws, the
    // script aborts, and the global `wsnd` is never created at all - at
    // which point every handler dies on `ReferenceError: wsnd is not
    // defined` before reaching the code that opens the page, and the
    // whole menu appears frozen. A silent no-op stand-in keeps the UI
    // fully usable; the only thing lost is the sound effect.
    if (typeof window.wsnd === "undefined" || window.wsnd === null) {
        window.wsnd = {
            play: function() {},
            load: function() {},
            stop: function() {}
        };
        return;
    }
    if (typeof wsnd.play !== "function") {
        wsnd.play = function() {};
        return;
    }
    var realPlay = wsnd.play.bind(wsnd);
    wsnd.play = function() {
        try {
            realPlay.apply(wsnd, arguments);
        } catch (e) {
            // Swallow it - a missing/late sound effect should never stop
            // the button from doing the thing it was clicked to do.
        }
    };
})();

(function initCursorAutoHide() {
    // Hides the mouse cursor as soon as the last input was a key press -
    // real keyboard, or the gamepad shim in nx.js, which dispatches the
    // D-pad/stick/A/B presses as synthetic keydown events too, so a
    // controller hides it exactly the same way. Shown again the moment
    // the mouse actually moves or is clicked, so it never lingers on
    // screen while someone's navigating without it, but never gets stuck
    // hidden for a mouse/touch user either.
    var root = document.documentElement;
    document.addEventListener("keydown", function() {
        root.classList.add("hide-cursor");
    }, true);
    ["mousemove", "mousedown"].forEach(function(evt) {
        document.addEventListener(evt, function() {
            root.classList.remove("hide-cursor");
        }, true);
    });
})();

var pageNum = 0.5;
var urltext = location.href;
var tftext = urltext.split("?");
var page0seBackCheck = true;
var btnActive = false;
var action1SE = false;
var capture1SE = false;
var captureMotion1SE = false;
var randomizerMove1SE = false;
var modeSE=true;
var playReport4, playReport5, playReport6, playReport7, playReport8, playReport9to14, playReport15to38, playReport39to62, playReportRandomizer;
var basicTimeout2, basicTimeout3, captureTimeout2, captureTimeout3, captureMotionTimeout2, captureMotionTimeout3, randomizerMoveTimeout2, randomizerMoveTimeout3;
var imgload1 = new Image();

/**
 * Release the shared preloader without issuing a bogus request.
 *
 * The old code assigned null to the preloader's src. Assigning null
 * stringifies it, so the browser resolves the *string* "null" against the
 * current directory and fires a real GET for html/USen/null - which 404s.
 * That happened on every single thumbnail focus, which is where the
 * constant stream of /null requests came from. Removing the attribute
 * drops the reference (letting the decoded image be collected) without
 * asking the network for anything.
 */
function releasePreloader(img) {
    img.onload = null;
    img.onerror = null;
    img.removeAttribute("src");
}

/**
 * Shown in the movie panel when a clip is missing, instead of leaving a
 * black box and re-404ing the same URL every time the thumb is focused.
 */
var MOVIE_FALLBACK = "../../img/temp/mov-not-open.webp";

/**
 * Remembers URLs that already failed once, so a missing clip costs a
 * single 404 for the whole session rather than one per focus.
 */
var missingMovies = Object.create(null);

/**
 * Preload `url`, then hand the caller the URL that should actually be
 * painted - the real clip if it loaded, the fallback still if it didn't.
 *
 * Replaces the old "set src, wait a fixed 200ms, paint whatever" pattern.
 * The 200ms timer is kept as a safety net rather than as the primary
 * mechanism: some embedded browsers never fire load/error for images
 * served from cache, and a panel that stays black forever would be worse
 * than one that paints slightly early.
 */
function preloadMovie(url, done) {
    if (missingMovies[url]) {
        done(MOVIE_FALLBACK);
        return;
    }
    var loader = new Image();
    var settled = false;
    var safety;

    function finish(resolved) {
        if (settled) {
            return;
        }
        settled = true;
        clearTimeout(safety);
        loader.onload = loader.onerror = null;
        done(resolved);
    }

    loader.onload = function() {
        finish(url);
    };
    loader.onerror = function() {
        // Remember the miss so this clip costs one 404 for the whole
        // session instead of one per thumbnail focus.
        missingMovies[url] = true;
        finish(MOVIE_FALLBACK);
    };
    loader.src = url;
    safety = setTimeout(function() {
        finish(url);
    }, 200);
}

/**
 * The 21 abilities specific to the randomizer, in the same order as the
 * #rmove1..#rmove21 thumbnails on the Randomizer Movement Controls page.
 * "video" builds the file name under video/randomizerabilities/
 * (e.g. "Long Jump" -> "abilitylongjump.webp").
 */
var RANDOMIZER_ABILITIES = [
    { name: "Neutral Throw", video: "abilityneutralthrow" },
    { name: "Up Throw", video: "abilityupthrow" },
    { name: "Down Throw", video: "abilitydownthrow" },
    { name: "Spin Throw", video: "abilityspinthrow" },
    { name: "Vault", video: "abilityvault" },
    { name: "Crouch", video: "abilitycrouch" },
    { name: "Backflip", video: "abilitybackflip" },
    { name: "Long Jump", video: "abilitylongjump" },
    { name: "Roll", video: "abilityroll" },
    { name: "Roll Boost", video: "abilityrollboost" },
    { name: "Ground Pound", video: "abilitygroundpound" },
    { name: "Ground Pound Jump", video: "abilitygroundpoundjump" },
    { name: "Dive", video: "abilitydive" },
    { name: "Double Jump", video: "abilitydoublejump" },
    { name: "Triple Jump", video: "abilitytriplejump" },
    { name: "Side Flip", video: "abilitysideflip" },
    { name: "Spin", video: "abilityspin" },
    { name: "Wall Jump", video: "abilitywalljump" },
    { name: "Ledge Grab", video: "abilityledgegrab" },
    { name: "Climb", video: "abilityclimb" },
    { name: "Swing", video: "abilityswing" }
];


window.onload = function() {

    // Turn the menu buttons on right away. Everything else in this
    // function touches optional/external stuff (the nx.js Switch API,
    // audio files, background video images) that can fail to load
    // depending on where this page is hosted. Previously, if any of
    // that startup code threw before firstpage() ran, btnActive got
    // stuck at false forever and every button stayed dead until
    // something unrelated (like flipping the theme switch, which
    // forces the page to redraw) happened to paper over it. Calling
    // firstpage() first - and wrapping the fragile bits below in
    // try/catch - means the buttons activate ~1s after load no matter
    // what else fails.


    if (pageNum != 7) {
        firstpage();
        var page0Timeout = setTimeout(function() {
            pageNum = 0;
            clearTimeout(page0Timeout);
        }, 1000);
    }

    var tocMovNum = Math.floor(Math.random() * 20) + 1;
    if (tocMovNum == 2) {
        tocMovNum = "2-nohand";
    } else if (tocMovNum > 5 && tocMovNum < 10) {
        tocMovNum = tocMovNum.toString(10) + "-nohand";
    } else if (tocMovNum == 12) {
        tocMovNum = tocMovNum.toString(10) + "-nohand";
    }
    var tocMovEl = document.getElementById('toc-mov');
    if (tocMovEl) {
        tocMovEl.style.backgroundImage = "url(../../video/action" + tocMovNum + ".webp)";
    }

    try {
        window.nx.playReport.setCounterSetIdentifier(0); /*0版*/
    } catch (e) {}

    try {
        wsnd.load({
            "seBack": "../../audio/UiBack.wav",
            "seDecide": "../../audio/UiDecide.wav",
            "UiCursor": "../../audio/UiCursor.wav",
            "UiTurnPage": "../../audio/UiTurnPage.wav",
            "UiToModeSelect": "../../audio/UiToModeSelect.wav"
        });
    } catch (e) {}

    function TouchEventFunc(e) {
        // Allow download buttons to work
        if (e.target.closest('.download-btn') || e.target.closest('.downloads-container') || e.target.closest('#historical-downloads-page')) {
            return;
        }
        e.preventDefault();
    }
    document.addEventListener("touchstart", TouchEventFunc);
    document.addEventListener("touchmove", TouchEventFunc);
    document.addEventListener("touchend", TouchEventFunc);

    try {
        window.nx.footer.unsetAssign('x');
        window.nx.footer.setAssign('L', '', customFunctionL, {
            se: ''
        });
        window.nx.footer.setAssign('R', '', customFunctionR, {
            se: ''
        });
    } catch (e) {}

    try {
        urlChange();
    } catch (e) {}

    try {
      window.nx.footer.setAssign('B', '', function () {
      var changelog_modal = document.getElementById('changelog-modal');
      if (changelog_modal && changelog_modal.style.display == "block") {
        changelog_modal.style.display = "none";
        return;
      }
        if (pageNum == 6) {
            // Close just the autofill panel first if it's open, rather
            // than backing all the way out of Spoiler Log out from under
            // the user.
            var autofillPanelB = document.getElementById('spoiler-autofill-panel');
            if (autofillPanelB && autofillPanelB.style.display === "block") {
                closeSpoilerAutofillPanel();
                var autofillBtnB = document.getElementById('spoiler-autofill-btn');
                if (autofillBtnB) {
                    autofillBtnB.focus();
                }
                return;
            }
            closeSpoilerLog();
            return;
        } else if (pageNum == 21) {
            closeHistoricalDownloads();
            return;
        } else if (pageNum == 12) {
            closeDownloads();
            return;
        } else if (pageNum == 13) {
            closeCredits();
            return;
        } else if (pageNum == 14) {
            closeActionGuide();
            return;
        } else if (pageNum == 15) {
            closeFeatures();
            return;
        } else if (pageNum == 18) {
            closeSkyboxTesting();
            return;
        } else if (pageNum == 20) {
            closeMultiplayer();
            return;
        } else if (pageNum == 16) {
            closeRandomizerActionGuide();
            return;
        } else if (pageNum == 17) {
            // Randomizer Movement Controls is only ever reached through the
            // Randomizer Action Guide overlay, so Cancel/B returns there -
            // mirrors the pageNum==4 handling below, but for the
            // id-addressed randomizer page and the randomizer overlay.
            wsnd.play("seBack");
            page0seBackCheck = false;
            timeout0 = setTimeout(function() {
                page0seBackCheck = true;
                clearTimeout(timeout0);
            }, 500);
            // Hides both variants and their own movie/description
            // panels, so backing out of the motion-free page leaves just
            // as clean a slate as backing out of the standard one.
            randomizerResetPages();
            randomizerMove1SE = false;
            clearTimeout(playReportRandomizer);
            document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[2].style.opacity = 1;
            document.getElementById('page-randomizer-action-guide').classList.add('active');
            document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Randomizer Action Guide";
            // Return focus to the entry the user actually came in through,
            // rather than always snapping back to the first one.
            document.getElementById(
                randomizerVariant === "motion"
                    ? "toRandomizerControllerMotion"
                    : "toRandomizerController"
            ).focus();
            pageNum = 16;
            return;
        } else if (pageNum == 19) {
            // Motion-Free Capture is only ever reached through the
            // Randomizer Action Guide overlay, so Cancel/B returns there -
            // mirrors the pageNum==17 handling above, but for the
            // capture-motion page and its own toc entry.
            wsnd.play("seBack");
            page0seBackCheck = false;
            timeout0 = setTimeout(function() {
                page0seBackCheck = true;
                clearTimeout(timeout0);
            }, 500);
            var captureMotionPage = document.getElementById('page-randomizer-capture-motion');
            captureMotionPage.style.opacity = 0;
            captureMotionPage.style.display = "none";
            var captureMotionMov = captureMotionPage.getElementsByClassName("action-mov")[0];
            captureMotionMov.style.display = "none";
            captureMotionMov.style.opacity = 0;
            captureMotionMov.style.boxShadow = "";
            captureMotionPage.getElementsByClassName("joycon-lr-desc")[0].style.display = "none";
            captureMotionPage.getElementsByClassName("joycon-side-desc")[0].style.display = "none";
            captureMotion1SE = false;
            document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[2].style.opacity = 1;
            document.getElementById('page-randomizer-action-guide').classList.add('active');
            document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Randomizer Action Guide";
            document.getElementById('toRandomizerCaptureAction').focus();
            pageNum = 16;
            return;
        } else if (pageNum == 1 || pageNum == 4 || pageNum == 5) {
            // Controls / Basic Actions / Capture Actions are only ever
            // reached through the Action Guide overlay now, so Cancel/B
            // should return there - not to the Main Page - and shouldn't
            // set inline "selected" styles on elements that are about to
            // be hidden (that residue was the cause of multiple hats
            // showing up next time the Action Guide was opened).
            wsnd.play("seBack");
            page0seBackCheck = false;
            timeout0 = setTimeout(function() {
                page0seBackCheck = true;
                clearTimeout(timeout0);
            }, 500);
            document.getElementsByClassName('page' + pageNum.toString(10))[0].style.opacity = 0;
            for (i = 1; i < 12; i++) {
                var pageEl = document.getElementsByClassName('page' + i.toString(10))[0];
                if (pageEl) {
                    pageEl.style.display = "none";
                }
            }
            var actionGuideFocusId;
            if (pageNum == 1) {
                actionGuideFocusId = 'toController';
            } else if (pageNum == 4) {
                document.getElementsByClassName("action-mov")[0].style.display = "none";
                document.getElementsByClassName("action-mov")[0].style.opacity = 0;
                document.getElementsByClassName('action-mov')[0].style.boxShadow = "";
                document.getElementsByClassName("joycon-lr-desc")[0].style.display = "none";
                document.getElementsByClassName("joycon-side-desc")[0].style.display = "none";
                action1SE = false;
                clearTimeout(playReport7, playReport15to38);
                actionGuideFocusId = 'toBasicAction';
            } else if (pageNum == 5) {
                document.getElementsByClassName("action-mov")[1].style.display = "none";
                document.getElementsByClassName("action-mov")[1].style.opacity = 0;
                document.getElementsByClassName('action-mov')[1].style.boxShadow = "";
                document.getElementsByClassName("joycon-lr-desc")[1].style.display = "none";
                document.getElementsByClassName("joycon-side-desc")[1].style.display = "none";
                capture1SE = false;
                clearTimeout(playReport8, playReport39to62);
                actionGuideFocusId = 'toCaptureAction';
            }
            document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[2].style.opacity = 1;
            document.getElementById('page-action-guide').classList.add('active');
            document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Classic Action Guide";
            document.getElementById(actionGuideFocusId).focus();
            pageNum = 14;
            return;
        }
        if (pageNum > 0.5) {
            wsnd.play("seBack");
            page0seBackCheck = false;

            timeout0 = setTimeout(function() {
                page0seBackCheck = true;
                clearTimeout(timeout0);
            }, 500);
            document.getElementsByClassName('page' + pageNum.toString(10))[0].style.opacity = 0;

            for (i = 1; i < 12; i++) {
                var pageEl = document.getElementsByClassName('page' + i.toString(10))[0];
                if (pageEl) {
                    pageEl.style.display = "none";
                }
                document.getElementsByClassName('page0')[0].style.display = "block";
            }

            document.getElementsByClassName('page0')[0].style.display = "block";
            document.getElementsByClassName('page0')[0].style.opacity = 1;
            document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = document.getElementById('footer-title').getElementsByTagName('span')[4].innerHTML;

            document.getElementsByClassName('btn-operation')[0].style.opacity = 1;
            document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
            document.getElementsByClassName('btn-operation')[2].style.opacity = 0;
            if (pageNum < 4) {
                document.getElementById('toController').focus();
                document.getElementById('toController').style.backgroundImage = 'url("../../video/cap-select.webp")';
                document.getElementById('toController').style.backgroundPositionX = "";
                document.getElementById('toController').style.color = "";
                document.getElementById('toController').style.backgroundColor = "";

            } else if (pageNum == 4) {
                document.getElementById('toBasicAction').style.backgroundImage = 'url("../../video/cap-select.webp")';
                document.getElementById('toBasicAction').style.backgroundPositionX = "";
                document.getElementById('toBasicAction').style.color = "";
                document.getElementById('toBasicAction').style.backgroundColor = "";
                document.getElementsByClassName("action-mov")[0].style.display = "none";
                document.getElementsByClassName("action-mov")[0].style.opacity = 0;
                document.getElementsByClassName('action-mov')[0].style.boxShadow = "";
                document.getElementsByClassName("joycon-lr-desc")[0].style.display = "none";
                document.getElementsByClassName("joycon-side-desc")[0].style.display = "none";
                document.getElementsByClassName('page4')[0].style.display = "none";
                document.getElementsByClassName("page0")[0].style.display = "block";
                action1SE = false;
                document.getElementById('toBasicAction').focus();
                clearTimeout(playReport7, playReport15to38);

            } else if (pageNum == 5) {
                document.getElementById('toCaptureAction').style.backgroundImage = 'url("../../video/cap-select.webp")';
                document.getElementById('toCaptureAction').style.backgroundPositionX = "";
                document.getElementById('toCaptureAction').style.color = "";
                document.getElementById('toCaptureAction').style.backgroundColor = "";
                document.getElementsByClassName("action-mov")[1].style.display = "none";
                document.getElementsByClassName("action-mov")[1].style.opacity = 0;
                document.getElementsByClassName('action-mov')[1].style.boxShadow = "";
                document.getElementsByClassName("joycon-lr-desc")[1].style.display = "none";
                document.getElementsByClassName("joycon-side-desc")[1].style.display = "none";
                document.getElementsByClassName('page5')[0].style.display = "none";
                document.getElementsByClassName("page0")[0].style.display = "block";
                capture1SE = false;
                document.getElementById('toCaptureAction').focus();
                clearTimeout(playReport8, playReport39to62);
            } else if (pageNum > 5) {
                document.getElementById('toOthers').focus();
                document.getElementById('toOthers').style.backgroundImage = 'url("../../video/cap-select.webp")';
                document.getElementById('toOthers').style.backgroundPositionX = "";
                document.getElementById('toOthers').style.color = "";
                document.getElementById('toOthers').style.backgroundColor = "";
                clearTimeout(playReport9to14);
            }
        } else if (pageNum == 0) {
            return;
        }
        pageNum = 0;

    }, {
        se: ''
    });
    } catch (e) {}

    document.onkeydown = function(e) {
      var featuresPageEl = document.getElementById('page-features');
      if (featuresPageEl && featuresPageEl.classList.contains('active')) {
        // The Features page owns its own keydown listener (arrow-key grid
        // navigation plus Escape/Backspace to close). Bail out here so we
        // don't preventDefault/steal focus out from under Cancel (when
        // btnActive is false).
        return;
      }
      if(btnActive){
        if (e.keyCode == 39) { //右
            e.preventDefault();
            customFunctionR();
        } else if (e.keyCode == 37) { //左
            e.preventDefault();
            customFunctionL();
        } else if (e.keyCode == 38 || e.keyCode == 40) { //上 / 下
            // Was a hard-coded chain of six IDs copied from the original
            // manual (toController -> toBasicAction -> toCaptureAction ->
            // toOthers -> toDownloads -> toCredits). The menu has changed
            // since: Features, Skybox Testing, the Action Guide and the
            // Randomizer Action Guide were unreachable with the arrow keys,
            // and pressing Up from Credits threw focus into the hidden
            // Action Guide overlay. Reading the list out of the DOM instead
            // keeps it correct no matter how the menu is edited later, and
            // makes the same code work inside both overlays.
            e.preventDefault();
            var goingDown = e.keyCode == 40;
            // The thumbnail grids (Basic Actions, Capture Actions x2,
            // Randomizer Movement x2) are only ever walked left/right by
            // customFunctionL/R's flat 1..N sequence - Up/Down did nothing
            // on them at all. gridUpDown() moves by a real row instead.
            if (pageNum == 4) {
                gridUpDown('action', '', 24, 12, goingDown);
                return;
            } else if (pageNum == 5) {
                gridUpDown('capture', '', 24, 12, goingDown);
                return;
            } else if (pageNum == 17) {
                gridUpDown('rmove', randomizerVariantFor(randomizerVariant).suffix, 21, 11, goingDown);
                return;
            } else if (pageNum == 19) {
                gridUpDown('capture', '-motion', 24, 12, goingDown);
                return;
            } else if (pageNum == 20) {
                return;
            }
            var items = menuItemsInScope();
            if (!items.length) {
                return;
            }
            var at = items.indexOf(document.activeElement);
            var step = e.keyCode == 38 ? -1 : 1;
            var next = at === -1 ? 0 : (at + step + items.length) % items.length;
            items[next].focus();
        };
      }else{
        e.preventDefault();
        var fallback = menuItemsInScope()[0];
        if (fallback) {
            fallback.focus();
        }
      }


    };



};


function customFunctionL() {
    if (pageNum == 6 || pageNum == 12 || pageNum == 13 || pageNum == 14 || pageNum == 15 || pageNum == 16 || pageNum == 18 || pageNum == 20 || pageNum == 21) {
        return;
    } else if (pageNum == 1) {
        wsnd.play("UiTurnPage");
        pageNum = 0.5;
        document.getElementsByClassName('page1')[0].style.opacity = 0;
        document.getElementsByClassName('page2')[0].style.opacity = 0;
        document.getElementsByClassName('page3')[0].style.opacity = 1;
        clearTimeout(playReport4);
        var timeoutl1 = setTimeout(function() {
            pageNum = 3;
            clearTimeout(timeoutl1);
        }, 300);
        playReport6 = setTimeout(function() {
            playReportCount(6);
            var removeplayReport6 = setTimeout(function() {
                clearTimeout(playReport6, removeplayReport6);
            }, 100);
        }, 2000);
    } else if (pageNum == 2) {
        wsnd.play("UiTurnPage");
        pageNum = 0.5;
        document.getElementsByClassName('page1')[0].style.opacity = 1;
        document.getElementsByClassName('page2')[0].style.opacity = 0;
        document.getElementsByClassName('page3')[0].style.opacity = 0;
        clearTimeout(playReport5);
        var timeoutl2 = setTimeout(function() {
            pageNum = 1;
            clearTimeout(timeoutl2);
        }, 300);
        playReport4 = setTimeout(function() {
            playReportCount(4);
            var removeplayReport4 = setTimeout(function() {
                clearTimeout(playReport4, removeplayReport4);
            }, 100);
        }, 2000);

    } else if (pageNum == 3) {
        pageNum = 0.5;
        wsnd.play("UiTurnPage");
        document.getElementsByClassName('page1')[0].style.opacity = 0;
        document.getElementsByClassName('page2')[0].style.opacity = 1;
        document.getElementsByClassName('page3')[0].style.opacity = 0;
        page2Open();
        clearTimeout(playReport6);
    } else if (pageNum == 4) {
        if (document.activeElement.id == "dummy-a-4") {
            document.getElementById('dummy-a-4').focus();
        }
        var actionNum = parseFloat(document.activeElement.id.slice(6));
        if (actionNum == 1) {
            actionNum = 25;
        }
        document.getElementById('action' + (actionNum - 1)).focus();

    } else if (pageNum == 5) {
        if (document.activeElement.id == "dummy-a-5") {
            document.getElementById('dummy-a-5').focus();
        }
        var captureNum = parseFloat(document.activeElement.id.slice(7));
        if (captureNum == 1) {
            captureNum = 25;
        }
        document.getElementById('capture' + (captureNum - 1)).focus();

    } else if (pageNum == 17) {
        // Suffix-aware so left/right wrap around inside whichever
        // Randomizer Movement page is open, instead of always jumping
        // focus onto the standard page's (hidden) thumbnails.
        var rSuffix = randomizerVariantFor(randomizerVariant).suffix;
        if (document.activeElement.id === "dummy-a-randomizer" + rSuffix) {
            document.getElementById("dummy-a-randomizer" + rSuffix).focus();
        }
        var rMoveNum = parseFloat(document.activeElement.id.slice(5));
        if (rMoveNum == 1) {
            rMoveNum = 22;
        }
        document.getElementById("rmove" + (rMoveNum - 1) + rSuffix).focus();

    } else if (pageNum == 19) {
        if (document.activeElement.id == "dummy-a-5-motion") {
            document.getElementById('dummy-a-5-motion').focus();
        }
        var captureMotionNumL = parseFloat(document.activeElement.id.slice(7));
        if (captureMotionNumL == 1) {
            captureMotionNumL = 25;
        }
        document.getElementById('capture' + (captureMotionNumL - 1) + '-motion').focus();

    } else if (pageNum > 5) {
        wsnd.play("UiTurnPage");
        clearTimeout(playReport9to14);
        if (pageNum == 6) {
            pageNum = 0.5;
            document.getElementsByClassName('page6')[0].style.opacity = 0;
            document.getElementsByClassName('page11')[0].style.opacity = 1;
            var timeoutl6 = setTimeout(function() {
                pageNum = 11;
                clearTimeout(timeoutl6);
            }, 300);
            playReport9to14 = setTimeout(function() {
                playReportCount(pageNum + 3);
                var removeplayReport9to14 = setTimeout(function() {
                    clearTimeout(playReport9to14, removeplayReport9to14);
                }, 100);
            }, 2000);
        } else {
            var newPage = pageNum - 1;
            var currentPage = pageNum;
            pageNum = 0.5;
            document.getElementsByClassName('page' + currentPage.toString(10))[0].style.opacity = 0;
            document.getElementsByClassName('page' + newPage.toString(10))[0].style.opacity = 1;
            if (newPage == 7) {
                document.getElementById('toModeChange').focus();
            } else {
                document.getElementById('dummy-a-6').focus();
            }
            var timeoutl7 = setTimeout(function() {
                pageNum = newPage;
                clearTimeout(timeoutl7);
            }, 300);
            playReport9to14 = setTimeout(function() {
                playReportCount(pageNum + 3);
                var removeplayReport9to14 = setTimeout(function() {
                    clearTimeout(playReport9to14, removeplayReport9to14);
                }, 100);
            }, 2000);
        }

    } else if (pageNum == 0) {
        document.activeElement.focus();
    }
}

function customFunctionR() {
    if (pageNum == 6 || pageNum == 12 || pageNum == 13 || pageNum == 14 || pageNum == 15 || pageNum == 16 || pageNum == 18 || pageNum == 20 || pageNum == 21) {
        return;
    } else if (pageNum == 1) {
        wsnd.play("UiTurnPage");
        pageNum = 0.5;
        document.getElementsByClassName('page1')[0].style.opacity = 0;
        document.getElementsByClassName('page2')[0].style.opacity = 1;
        document.getElementsByClassName('page3')[0].style.opacity = 0;
        clearTimeout(playReport4);
        page2Open();
    } else if (pageNum == 2) {
        wsnd.play("UiTurnPage");
        pageNum = 0.5;
        document.getElementsByClassName('page1')[0].style.opacity = 0;
        document.getElementsByClassName('page2')[0].style.opacity = 0;
        document.getElementsByClassName('page3')[0].style.opacity = 1;
        clearTimeout(playReport5);
        var timeoutr3 = setTimeout(function() {
            pageNum = 3;
            clearTimeout(timeoutr3);
        }, 300);
        playReport6 = setTimeout(function() {
            playReportCount(6);
            var removeplayReport6 = setTimeout(function() {
                clearTimeout(playReport6, removeplayReport6);
            }, 100);
        }, 2000);
    } else if (pageNum == 3) {
        wsnd.play("UiTurnPage");
        pageNum = 0.5;
        document.getElementsByClassName('page1')[0].style.opacity = 1;
        document.getElementsByClassName('page2')[0].style.opacity = 0;
        document.getElementsByClassName('page3')[0].style.opacity = 0;
        clearTimeout(playReport6);
        var timeoutr1 = setTimeout(function() {
            pageNum = 1;
            clearTimeout(timeoutr1);
        }, 300);
        playReport4 = setTimeout(function() {
            playReportCount(4);
            var removeplayReport4 = setTimeout(function() {
                clearTimeout(playReport4, removeplayReport4);
            }, 100);
        }, 2000);
    } else if (pageNum == 4) {
        if (document.activeElement.id == "dummy-a-4") {
            document.getElementById('dummy-a-4').focus();
        }
        var actionNum = parseFloat(document.activeElement.id.slice(6));
        if (actionNum > 23) {
            actionNum = 0;
        }
        document.getElementById('action' + (actionNum + 1)).focus();

    } else if (pageNum == 5) {
        if (document.activeElement.id == "dummy-a-5") {
            document.getElementById('dummy-a-5').focus();
        }
        var capturenNum = parseFloat(document.activeElement.id.slice(7));
        if (capturenNum > 23) {
            capturenNum = 0;
        }
        document.getElementById('capture' + (capturenNum + 1)).focus();

    } else if (pageNum == 17) {
        var rSuffixR = randomizerVariantFor(randomizerVariant).suffix;
        if (document.activeElement.id === "dummy-a-randomizer" + rSuffixR) {
            document.getElementById("dummy-a-randomizer" + rSuffixR).focus();
        }
        var rMoveNumR = parseFloat(document.activeElement.id.slice(5));
        if (rMoveNumR > 20) {
            rMoveNumR = 0;
        }
        document.getElementById("rmove" + (rMoveNumR + 1) + rSuffixR).focus();

    } else if (pageNum == 19) {
        if (document.activeElement.id == "dummy-a-5-motion") {
            document.getElementById('dummy-a-5-motion').focus();
        }
        var captureMotionNumR = parseFloat(document.activeElement.id.slice(7));
        if (captureMotionNumR > 23) {
            captureMotionNumR = 0;
        }
        document.getElementById('capture' + (captureMotionNumR + 1) + '-motion').focus();

    } else if (pageNum > 5) {
        wsnd.play("UiTurnPage");
        clearTimeout(playReport9to14);
        if (pageNum == 11) {
            pageNum = 0.5;
            document.getElementsByClassName('page11')[0].style.opacity = 0;
            document.getElementsByClassName('page6')[0].style.opacity = 1;
            var timeoutr12 = setTimeout(function() {
                pageNum = 6;
                clearTimeout(timeoutr12);
            }, 300)
            playReport9to14 = setTimeout(function() {
                playReportCount(pageNum + 3);
                var removeplayReport9to14 = setTimeout(function() {
                    clearTimeout(playReport9to14, removeplayReport9to14);
                }, 100);
            }, 2000);
        } else {
            var newPage = pageNum + 1;
            var currentPage = pageNum;
            pageNum = 0.5;
            document.getElementsByClassName('page' + currentPage.toString(10))[0].style.opacity = 0;
            document.getElementsByClassName('page' + newPage.toString(10))[0].style.opacity = 1;
            if (newPage == 7) {
                document.getElementById('toModeChange').focus();
            } else {
                document.getElementById('dummy-a-6').focus();
            }
            var timeoutr5 = setTimeout(function() {
                pageNum = newPage;
                clearTimeout(timeoutr5)
            }, 300);
            playReport9to14 = setTimeout(function() {
                playReportCount(pageNum + 3);
                var removeplayReport9to14 = setTimeout(function() {
                    clearTimeout(playReport9to14, removeplayReport9to14);
                }, 100);
            }, 2000);
        }
    } else if (pageNum == 0) {
        document.activeElement.focus();
    }
}

function urlChange() {
    if (tftext[1][0] == 1) {
        document.getElementsByClassName('footer-L')[0].src = "../../img/two-play-footer-L-stick.webp";
        document.getElementsByClassName('footer-L')[1].src = "../../img/two-play-footer-L-stick.webp";
        document.getElementsByClassName('footer-A')[0].src = "../../img/two-play-footer-btn-A.webp";
        document.getElementsByClassName('footer-B')[0].src = "../../img/two-play-footer-btn-B.webp";
        document.getElementsByClassName('footer-B')[1].src = "../../img/two-play-footer-btn-B.webp";
        document.getElementsByClassName('footer-B')[2].src = "../../img/two-play-footer-btn-B.webp";
        if (document.getElementById('L-stick-gray2') != null) {
            document.getElementById('L-stick-gray2').src = "../../img/two-play-L-stick-gray2.webp";
        }
        if (document.getElementById('assist-a-btn') != null) {
            document.getElementById('assist-a-btn').src = "../../img/two-play-btn-A-gold.webp";
        }
        if (document.getElementById("btn-Y-gray") != null) {
            document.getElementById('btn-Y-gray').src = "../../img/two-play-btn-Y-gray.webp";
        }

        var leftArrowCount = document.getElementsByClassName('left-arrow').length;
        for (var i = 0; i < leftArrowCount; i++) {
            document.getElementsByClassName('left-arrow')[i].src = "../../img/two-play-left-arrow.webp";
            document.getElementsByClassName('right-arrow')[i].src = "../../img/two-play-right-arrow.webp";
        }
    }
    for (var i = 0; i < 3; i++) {
        if (tftext[2][i] == 0) {
            if (i == 0) {
                for (var j = 6; j < 13; j++) {
                    document.getElementById("action" + j).getElementsByTagName("img")[0].src = "../../img/temp/black-question.webp";
                    document.getElementById('action' + j).getElementsByTagName('img')[0].style.opacity = 0.08;
                    document.getElementsByClassName("action" + j + "-cap")[0].style.opacity = 0;
                }
            } else if (i == 1) {
                document.getElementById("action23").getElementsByTagName("img")[0].src = "../../img/temp/black-question.webp";
                document.getElementById('action23').getElementsByTagName('img')[0].style.opacity = 0.08;
            } else if (i == 2) {
                document.getElementById("action24").getElementsByTagName("img")[0].src = "../../img/temp/black-question.webp";
                document.getElementById('action24').getElementsByTagName('img')[0].style.opacity = 0.08;
            }
        }

    }
    for (var j = 0; j < 24; j++) {
        if (tftext[3][j] == 0) {
            document.getElementById("capture" + (j + 1)).getElementsByTagName("img")[0].src = "../../img/temp/black-question.webp";
            document.getElementById("capture" + (j + 1)).getElementsByTagName('img')[0].style.opacity = 0.08;
            document.getElementsByClassName('action-desc')[1].getElementsByTagName("h2")[j].innerHTML = "?";
            document.getElementsByClassName('action-desc')[1].getElementsByClassName("capture-ms")[j].innerHTML = "";
        }
    }
    if (tftext[5][0] == 1) {
        if (document.getElementById('assist-mode-desc-span') != null) {
            document.getElementById('assist-mode-desc-span').style.height = "263px";
        }
    }
}

function firstpage() {
    btnActive = false;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 1;
    var firstpage1 = setTimeout(function() {
        btnActive = true;
        clearTimeout(firstpage1);
    }, 1000)

}

/**
 * Shared visibility filter behind menuItemsInScope() - skips anything
 * hidden (a collapsed autofill group, a not-yet-loaded spoiler viewer)
 * so it can never swallow focus.
 */
function focusableInScope(scope, selector) {
    if (!scope) {
        return [];
    }
    return Array.prototype.filter.call(
        scope.querySelectorAll(selector),
        function(el) {
            return el.offsetParent !== null || el.getClientRects().length > 0;
        }
    );
}

/**
 * The focusable menu entries the arrow keys should cycle through right
 * now: the entries of whichever Action Guide overlay is open, the real
 * content of whichever sub-page is open (Downloads, Skybox, Credits,
 * Spoiler Log - including its autofill panel once that's open; none of
 * these have an on-screen Back button any more, B/Cancel covers it), or
 * the main menu's own list when none of those apply. Derived from the
 * DOM so adding or removing an entry never needs a matching edit here.
 * (The thumbnail grids - pageNum 4/5/17/19 - are handled separately by
 * gridUpDown(), since they need row-aware movement, not list cycling.)
 */
function menuItemsInScope() {
    var overlay = document.querySelector(".action-guide-page.active");
    if (overlay) {
        return focusableInScope(overlay, ".toc > li > a");
    }
    if (pageNum == 21) {
        return focusableInScope(document.getElementById("historical-downloads-page"), ".hd-item");
    }
    if (pageNum == 12) {
        var mainItems = focusableInScope(document.getElementsByClassName("downloads-page")[0], ".download-btn");
        var hdBtn = document.querySelector(".hd-open-btn");
        if (hdBtn && hdBtn.style.display !== "none") {
            mainItems.unshift(hdBtn);
        }
        return mainItems;
    }
    if (pageNum == 18) {
        return focusableInScope(document.getElementsByClassName("skybox-page")[0], ".download-btn");
    }
    if (pageNum == 13) {
        return focusableInScope(document.getElementsByClassName("credits-page")[0], ".social-link");
    }
    if (pageNum == 6) {
        var autofillPanel = document.getElementById("spoiler-autofill-panel");
        if (autofillPanel && autofillPanel.style.display === "block") {
            return focusableInScope(autofillPanel, ".spoiler-autofill-section-header, .spoiler-autofill-item, .spoiler-search");
        }
        return focusableInScope(
            document.getElementsByClassName("spoiler-page")[0],
            ".spoiler-load-btn, .spoiler-section-item, .spoiler-reload-btn, .spoiler-search, .spoiler-autofill-btn"
        );
    }
    return focusableInScope(document.getElementsByClassName("page0")[0], ".toc > li > a");
}

/**
 * Row/column-aware Up/Down for the thumbnail grids (Basic Actions, Capture
 * Actions x2, Randomizer Movement x2). L/R already walks these as a flat
 * 1..N sequence (customFunctionL/R); this mirrors that same sequence but
 * moves by a real row instead. Clamps into the nearest real column on a
 * short final row (e.g. Basic Actions' 25th tile, alone on its own row)
 * instead of overflowing past N or landing on a nonexistent id.
 */
function gridFocusId(idPrefix, idSuffix, total, columns, current, goingDown) {
    var rows = Math.ceil(total / columns);
    var lastRowLen = total - columns * (rows - 1);
    var row = Math.floor((current - 1) / columns);
    var col = (current - 1) % columns;
    var newRow = goingDown ? row + 1 : row - 1;
    if (newRow >= rows) {
        newRow = 0;
    } else if (newRow < 0) {
        newRow = rows - 1;
    }
    var rowLen = newRow === rows - 1 ? lastRowLen : columns;
    var newCol = Math.min(col, rowLen - 1);
    return idPrefix + (newRow * columns + newCol + 1) + idSuffix;
}

function gridUpDown(idPrefix, idSuffix, total, columns, goingDown) {
    var activeId = document.activeElement.id;
    var current = 1;
    if (activeId.indexOf(idPrefix) === 0) {
        var numMatch = activeId.slice(idPrefix.length).match(/^(\d+)/);
        if (numMatch) {
            current = parseInt(numMatch[1], 10);
        }
    }
    var target = document.getElementById(gridFocusId(idPrefix, idSuffix, total, columns, current, goingDown));
    if (target) {
        target.focus();
    }
}

function menuSelect(e) {
    pageNum = 0.5;
    if (btnActive) {
        wsnd.play("seDecide");
        footerText();
        e.style.backgroundImage = "none";
        e.style.backgroundColor = "#525252";
        e.style.color = "#fff";

        var menuTimeout = setTimeout(function() {
            if (e.id == "toController") {
                page1Open(e);
            } else if (e.id == "toBasicAction") {
                page4Open(e);
            } else if (e.id == "toCaptureAction") {
                page5Open(e);
            }
            clearTimeout(menuTimeout);
        }, 100);
    }
}

function menuBlur(e) {
    // "none", not url("") - an empty url() is resolved against the
    // current document, so the browser fetches index.html again and
    // tries to decode it as an image every time an item loses focus.
    e.style.backgroundImage = "none";
}

function menuFocus(e) {
    wsnd.play("UiCursor");
    e.style.backgroundImage = 'url("../../video/cap-select.webp")';
}

function footerText() {
    document.getElementsByClassName('footer-choose')[1].innerHTML = document.getElementsByClassName('footer-choose')[0].innerHTML;
    document.getElementsByClassName('footer-back')[1].innerHTML = document.getElementsByClassName('footer-back')[0].innerHTML;
    document.getElementsByClassName('footer-back')[2].innerHTML = document.getElementsByClassName('footer-back')[0].innerHTML;
}

function page1Open(e) {
    pageNum = 0.5;
    for (i = 1; i < 4; i++) {
        document.getElementsByClassName('page' + i.toString(10))[0].style.display = "block";
        document.getElementById('dummy-a-1').focus();
    }
    document.getElementsByClassName("page0")[0].style.opacity = 0;
    document.getElementsByClassName("page0")[0].style.display = "none";
    document.getElementsByClassName("page1")[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
    // L/R pages between Controls/Two Players/Play Style, so this footer
    // needs the L-stick "Select" hint too, not just Cancel.
    footerText();
    document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[2].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = document.getElementById('footer-title').getElementsByTagName('span')[0].innerHTML;
    callOutRedPage1();
    callOutGrayPage1();
    var page1Timeout = setTimeout(function() {
        pageNum = 1;
        clearTimeout(page1Timeout);
    }, 300);
    playReport4 = setTimeout(function() {
        playReportCount(4);
        var removeplayReport4 = setTimeout(function() {
            clearTimeout(playReport4, removeplayReport4);
        }, 100);
    }, 2000);
}

function callOutRedPage1() {
    var redLine = document.getElementById("call-out-red").getContext("2d");
    var redDashLine = document.getElementById("call-out-red-dash").getContext("2d");

    redLine.strokeStyle = "#F80026";
    redLine.lineWidth = 3;

    redLine.beginPath();
    redLine.setLineDash([]);
    redLine.strokeStyle = "#F80026";
    redLine.moveTo(516, 296);
    redLine.lineTo(413, 296);
    redLine.stroke();

    redLine.strokeStyle = "#F80026";
    redLine.moveTo(758, 270);
    redLine.lineTo(900, 270);
    redLine.lineTo(900, 308);
    redLine.stroke();

    redLine.strokeStyle = "#F80026";
    redLine.moveTo(766, 316);
    redLine.lineTo(766, 491);
    redLine.lineTo(866, 491);
    redLine.stroke();

    redDashLine.strokeStyle = "#F80026";
    redDashLine.lineWidth = 3;
    redDashLine.setLineDash([11, 8, 10, 8, 20, 8, 12, 8, 12, 8, 12]);
    redDashLine.moveTo(490, 235);
    redDashLine.lineTo(490, 188);
    redDashLine.lineTo(410, 188);
    redDashLine.stroke();
}

function callOutGrayPage1() {
    var ctl = document.getElementById("call-out-gray1").getContext("2d");
    ctl.strokeStyle = "#9fa0a0";
    ctl.lineWidth = 3;
    ctl.setLineDash([]);
    ctl.beginPath();
    ctl.moveTo(536, 252);
    ctl.lineTo(536, 126);
    ctl.lineTo(339, 126);
    ctl.stroke();

    ctl.moveTo(494, 382);
    ctl.lineTo(339, 382);
    ctl.stroke();

    ctl.strokeStyle = "#b59d00";
    ctl.lineWidth = 3;
    ctl.setLineDash([]);
    ctl.beginPath();
    ctl.moveTo(530, 372);
    ctl.lineTo(530, 560);
    ctl.lineTo(339, 560);
    ctl.stroke();


    var ctr = document.getElementById("call-out-gray2").getContext("2d");
    ctr.strokeStyle = "#9fa0a0";
    ctr.lineWidth = 3;
    ctr.setLineDash([]);
    ctr.beginPath();
    ctr.moveTo(726, 248);
    ctr.lineTo(726, 126);
    ctr.lineTo(940, 126);
    ctr.stroke();

    ctr.moveTo(756, 231);
    ctr.lineTo(756, 180);
    ctr.lineTo(940, 180);
    ctr.stroke();

    ctr.moveTo(751, 364);
    ctr.lineTo(751, 560);
    ctr.lineTo(940, 560);
    ctr.stroke();
}

function page2Open() {
    callOutRedPage2();
    callOutGrayPage2();
    var page2Timeout = setTimeout(function() {
        pageNum = 2;
        clearTimeout(page2Timeout);
    }, 300);
    playReport5 = setTimeout(function() {
        playReportCount(5);
        var removeplayReport5 = setTimeout(function() {
            clearTimeout(playReport5, removeplayReport5);
        }, 100);
    }, 2000);

}


function callOutRedPage2() {
    var redLineL = document.getElementById("call-out-page2red-left").getContext("2d");
    var redLineR = document.getElementById("call-out-page2red-right").getContext("2d");

    redLineL.strokeStyle = "#F80026";
    redLineL.lineWidth = 3;
    redLineR.strokeStyle = "#F80026";
    redLineR.lineWidth = 3;

    redLineL.beginPath();
    redLineL.moveTo(382, 459);
    redLineL.lineTo(382, 289);
    redLineL.lineTo(366, 289);
    redLineL.stroke();

    redLineL.moveTo(352, 408);
    redLineL.lineTo(352, 386);
    redLineL.stroke();

    redLineL.moveTo(345, 476);
    redLineL.lineTo(345, 512);
    redLineL.stroke();

    redLineL.moveTo(410, 486);
    redLineL.lineTo(410, 608);
    redLineL.lineTo(366, 608);
    redLineL.stroke();

    redLineR.moveTo(859, 408);
    redLineR.lineTo(859, 196);
    redLineR.lineTo(912, 196);
    redLineR.stroke();

    redLineR.moveTo(883, 466);
    redLineR.lineTo(883, 264);
    redLineR.lineTo(912, 264);
    redLineR.stroke();

    redLineR.moveTo(921, 459);
    redLineR.lineTo(921, 357);
    redLineR.stroke();

    redLineR.moveTo(947, 490);
    redLineR.lineTo(947, 582);
    redLineR.stroke();
}

function callOutGrayPage2() {
    var grayLineL = document.getElementById("call-out-page2gray-left").getContext("2d");
    var grayLineR = document.getElementById("call-out-page2gray-right").getContext("2d");
    grayLineL.strokeStyle = "#9fa0a0";
    grayLineL.lineWidth = 3;
    grayLineL.setLineDash([]);
    grayLineR.strokeStyle = "#9fa0a0";
    grayLineR.lineWidth = 3;
    grayLineR.setLineDash([]);

    grayLineL.beginPath();
    grayLineL.moveTo(397, 446);
    grayLineL.lineTo(397, 190);
    grayLineL.lineTo(288, 190);


    grayLineL.moveTo(304, 454);
    grayLineL.lineTo(288, 454);
    grayLineL.stroke();

    grayLineR.moveTo(936, 444);
    grayLineR.lineTo(936, 396);
    grayLineR.lineTo(996, 396);
    grayLineR.stroke();

    grayLineR.moveTo(966, 466);
    grayLineR.lineTo(966, 541);
    grayLineR.lineTo(642, 541);
    grayLineR.lineTo(642, 311);
    grayLineR.stroke();
}



function page4Open(e) {
    pageNum = 0.5;
    document.getElementsByClassName("page0")[0].style.display = "none";
    document.getElementsByClassName('page4')[0].style.display = "block";
    document.getElementById('dummy-a-4').focus();

    document.getElementsByClassName('page0')[0].style.opacity = 0;
    document.getElementsByClassName('page4')[0].style.opacity = 1;

    document.getElementsByClassName("action-mov")[0].style.display = "block";


    document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
    document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[2].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = document.getElementById('footer-title').getElementsByTagName('span')[1].innerHTML;


    document.getElementsByClassName("action-mov")[0].style.opacity = 1;
    document.getElementsByClassName("joycon-lr-desc")[0].style.display = "block";
    document.getElementsByClassName("joycon-side-desc")[0].style.display = "block";
    document.getElementsByClassName('page4')[0].style.display = "block"; //連打対策
    document.getElementById('action1').focus();
    pageNum = 4;

    playReport7 = setTimeout(function() {
        playReportCount(7);
        var removeplayReport7 = setTimeout(function() {
            clearTimeout(playReport7, removeplayReport7);
        }, 100);
    }, 2000);
}

function page5Open(e) {
    pageNum = 0.5;
    document.getElementsByClassName("page0")[0].style.display = "none";
    document.getElementsByClassName('page5')[0].style.display = "block";
    document.getElementById('dummy-a-5').focus();

    document.getElementsByClassName("action-mov")[1].style.display = "block";

    document.getElementsByClassName('page0')[0].style.opacity = 0;
    document.getElementsByClassName('page5')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
    document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[2].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = document.getElementById('footer-title').getElementsByTagName('span')[2].innerHTML;

    document.getElementsByClassName("action-mov")[1].style.opacity = 1;
    document.getElementsByClassName("action-mov")[1].style.display = "block";
    document.getElementsByClassName("joycon-lr-desc")[1].style.display = "block";
    document.getElementsByClassName("joycon-side-desc")[1].style.display = "block";
    document.getElementsByClassName('page5')[0].style.display = "block"; //連打対策
    document.getElementById('capture1').focus();
    pageNum = 5;

    playReport8 = setTimeout(function() {
        playReportCount(8);
        var removeplayReport8 = setTimeout(function() {
            clearTimeout(playReport8, removeplayReport8);
        }, 100);
    }, 2000);

}

/**
 * The two Randomizer Movement pages are markup twins: same 21 thumbnails,
 * same layout, different IDs (the motion-free one carries a "-motion"
 * suffix on every ID). Everything below is written against whichever one
 * is currently open rather than against hard-coded IDs or hard-coded
 * getElementsByClassName indexes, which is what kept the -motion page from
 * working: it was displayed, but every handler kept writing the title,
 * descriptions and movie panel into the *other* (hidden) page, and kept
 * moving focus back onto the other page's thumbnails.
 */
var RANDOMIZER_VARIANTS = {
    standard: {
        page: "page-randomizer-movement",
        suffix: "",
        title: "Randomizer Movement Controls"
    },
    motion: {
        page: "page-randomizer-movement-motion",
        suffix: "-motion",
        title: "Randomizer Movement Motion-Free Controls"
    }
};

/** Which of the two is on screen right now. */
var randomizerVariant = "standard";

function randomizerVariantFor(name) {
    return RANDOMIZER_VARIANTS[name] || RANDOMIZER_VARIANTS.standard;
}

/** The <div class="page page-randomizer-movement"> for a variant. */
function randomizerPageEl(name) {
    return document.getElementById(randomizerVariantFor(name).page);
}

/**
 * Works out which variant a thumbnail belongs to from its own ID, so the
 * onfocus handlers don't have to be told twice. Falls back to whatever is
 * currently open (used by keyboard/controller navigation).
 */
function randomizerVariantOf(el) {
    if (el && el.id && el.id.slice(-7) === "-motion") {
        return "motion";
    }
    if (el && el.id) {
        return "standard";
    }
    return randomizerVariant;
}

/** Hide both pages and their movie panels - used on open and on back. */
function randomizerResetPages() {
    for (var key in RANDOMIZER_VARIANTS) {
        var page = randomizerPageEl(key);
        if (!page) {
            continue;
        }
        page.style.opacity = 0;
        page.style.display = "none";
        var mov = page.getElementsByClassName("action-mov")[0];
        if (mov) {
            mov.style.display = "none";
            mov.style.opacity = 0;
            mov.style.boxShadow = "";
        }
        var lr = page.getElementsByClassName("joycon-lr-desc")[0];
        var side = page.getElementsByClassName("joycon-side-desc")[0];
        if (lr) {
            lr.style.display = "none";
        }
        if (side) {
            side.style.display = "none";
        }
    }
}

function randomizerMovementOpen(name) {
    var variant = randomizerVariantFor(name);
    randomizerVariant = RANDOMIZER_VARIANTS[name] ? name : "standard";

    pageNum = 0.5;
    randomizerResetPages();

    var page = randomizerPageEl(randomizerVariant);
    document.getElementsByClassName("page0")[0].style.display = "none";
    document.getElementsByClassName("page0")[0].style.opacity = 0;

    page.style.display = "block";
    page.style.opacity = 1;

    var mov = page.getElementsByClassName("action-mov")[0];
    mov.style.display = "block";
    mov.style.opacity = 1;
    page.getElementsByClassName("joycon-lr-desc")[0].style.display = "block";
    page.getElementsByClassName("joycon-side-desc")[0].style.display = "block";

    document.getElementsByClassName("btn-operation")[0].style.opacity = 0;
    document.getElementsByClassName("btn-operation")[1].style.opacity = 1;
    document.getElementsByClassName("btn-operation")[2].style.opacity = 0;
    document.getElementsByClassName("page-title")[0]
        .getElementsByTagName("span")[0].innerHTML = variant.title;

    randomizerMove1SE = false;
    document.getElementById("dummy-a-randomizer" + variant.suffix).focus();
    document.getElementById("rmove1" + variant.suffix).focus();
    pageNum = 17;

    // NOTE: intentionally not calling playReportCount() here - the existing
    // counter IDs (4/5/6/7/8...) are already assigned to other pages, and
    // this page needs its own free counter ID once one is picked.
}

/** Kept as a named entry point; the motion page is just the other variant. */
function openRandomizerMovementMotion() {
    randomizerMovementOpen("motion");
}

/**
 * Motion-Free Capture - a straight duplicate of the Classic Action
 * Guide's Capture Actions page (page5), reachable from the Randomizer
 * Action Guide overlay instead. Every id in its markup carries a
 * "-motion" suffix, and it's addressed by id / scoped within its own
 * page element throughout (never a bare getElementsByClassName('page5')
 * or global "action-mov" index), so it can't collide with page5Open()/
 * captureMov() or shift their hard-coded indices.
 */
function randomizerCaptureMotionOpen() {
    pageNum = 0.5;

    var page = document.getElementById('page-randomizer-capture-motion');
    document.getElementsByClassName("page0")[0].style.display = "none";
    document.getElementsByClassName("page0")[0].style.opacity = 0;

    page.style.display = "block";
    page.style.opacity = 1;

    var mov = page.getElementsByClassName("action-mov")[0];
    mov.style.display = "block";
    mov.style.opacity = 1;
    page.getElementsByClassName("joycon-lr-desc")[0].style.display = "block";
    page.getElementsByClassName("joycon-side-desc")[0].style.display = "block";

    document.getElementsByClassName("btn-operation")[0].style.opacity = 0;
    document.getElementsByClassName("btn-operation")[1].style.opacity = 1;
    document.getElementsByClassName("btn-operation")[2].style.opacity = 0;
    document.getElementsByClassName("page-title")[0]
        .getElementsByTagName("span")[0].innerHTML = "Motion-Free Capture";

    captureMotion1SE = false;
    document.getElementById("dummy-a-5-motion").focus();
    document.getElementById("capture1-motion").focus();
    pageNum = 19;
}


function openSpoilerLog() {
    wsnd.play("seDecide");
    footerText();
    document.getElementById('toOthers').style.backgroundColor = "#525252";
    document.getElementById('toOthers').style.color = "#fff";
    var spoilerTimeout = setTimeout(function() {
        document.getElementsByClassName('page0')[0].style.opacity = 0;
        document.getElementsByClassName('page0')[0].style.display = "none";
        document.getElementsByClassName('page6')[0].style.display = "block";
        document.getElementsByClassName('page6')[0].style.opacity = 1;
        document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Spoiler Log";
        document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
        document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
        pageNum = 6;
        var spoilerFirstFocus = menuItemsInScope()[0];
        if (spoilerFirstFocus) {
            spoilerFirstFocus.focus();
        }
        clearTimeout(spoilerTimeout);
    }, 100);
}

function closeSpoilerLog() {
    wsnd.play("seBack");
    document.getElementsByClassName('page6')[0].style.opacity = 0;
    document.getElementsByClassName('page6')[0].style.display = "none";
    document.getElementsByClassName('page0')[0].style.display = "block";
    document.getElementsByClassName('page0')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "";
    document.getElementById('toOthers').style.backgroundColor = "";
    document.getElementById('toOthers').style.color = "";
    document.getElementById('toOthers').focus();
    pageNum = 0;
}

var spoilerSections = [];
var spoilerActiveIndex = 0;
/**
 * Every capture/ability tag (lowercased) present in the currently
 * rendered section - rebuilt each time renderSpoilerSection runs, from
 * the actual row.tags data rather than the static icon-filename tables.
 * This guarantees exact-match search covers every capture and ability
 * this specific log actually uses, not just the ones with a hand-picked
 * entry in CAPTURE_ICON_FILENAMES/ABILITY_ICON_FILENAMES.
 */
var spoilerKnownTags = {};

function loadSpoilerFile(file) {
    if (!file) {
        return;
    }
    var reader = new FileReader();
    reader.onload = function(e) {
        parseSpoilerLog(e.target.result);
        document.getElementById('spoiler-filename').textContent = file.name;
        document.getElementById('spoiler-empty').style.display = "none";
        document.getElementById('spoiler-viewer').style.display = "flex";
    };
    reader.onerror = function() {
        var content = document.getElementById('spoiler-content');
        content.textContent = "Could not read that file. Please try again with a plain text (.txt) spoiler log.";
    };
    reader.readAsText(file);
}

function parseSpoilerLog(text) {
    var lines = text.split(/\r\n|\r|\n/);
    var headerPattern = /^\s*===\s*(.+?)\s*===\s*$/;
    spoilerSections = [];
    var current = null;

    for (var i = 0; i < lines.length; i++) {
        var match = lines[i].match(headerPattern);
        if (match) {
            current = {
                title: match[1],
                lines: []
            };
            spoilerSections.push(current);
        } else if (current) {
            current.lines.push(lines[i]);
        } else if (lines[i].trim() !== "") {
            if (spoilerSections.length === 0 || spoilerSections[0].title !== "Overview") {
                spoilerSections.unshift({
                    title: "Overview",
                    lines: []
                });
                current = spoilerSections[0];
            }
            current.lines.push(lines[i]);
        }
    }

    if (spoilerSections.length === 0) {
        spoilerSections.push({
            title: "Spoiler Log",
            lines: lines
        });
    }

    spoilerSections = mergeSphereSections(spoilerSections);
    relabelSeedOverviewSection(spoilerSections);
    removeMoonRockKeysSection(spoilerSections);
    mergeMoonRequirementsInOrder(spoilerSections);
    mergeSuggestedProgressPathIntoSpheres(spoilerSections);
    mergeFinalObjectiveIntoSeedOverview(spoilerSections);
    removeEmptyEnemyCaptureAssignmentSection(spoilerSections);
    renameSpoilerSections(spoilerSections);

    var listEl = document.getElementById('spoiler-section-list');
    listEl.innerHTML = "";
    for (var s = 0; s < spoilerSections.length; s++) {
        var item = document.createElement('a');
        item.href = "javascript:void(0);";
        item.className = "spoiler-section-item";
        item.setAttribute('data-index', s.toString(10));
        var iconImg = document.createElement('img');
        iconImg.className = "spoiler-icon spoiler-section-icon";
        iconImg.src = SPOILER_ICON_BASE + sectionTitleToIconKey(spoilerSections[s].title) + ".png";
        iconImg.onerror = function() { this.style.display = "none"; };
        iconImg.alt = "";
        item.appendChild(iconImg);
        var labelSpan = document.createElement('span');
        labelSpan.textContent = spoilerSections[s].title;
        item.appendChild(labelSpan);
        item.onclick = (function(idx) {
            return function() {
                showSpoilerSection(idx);
            };
        })(s);
        listEl.appendChild(item);
    }

    spoilerActiveIndex = 0;
    showSpoilerSection(0);
}

/**
 * Randomizer logs typically emit a separate "=== Sphere N ===" section
 * for every single sphere, which turns the sidebar into dozens of
 * near-identical entries. This collapses any consecutive run of
 * "Sphere <number>" sections into one "Spheres" section, using each
 * sphere's own title as a (visually distinct) group header inside it.
 */
function mergeSphereSections(sections) {
    var spherePattern = /^Sphere\s+\d+$/i;
    var result = [];
    var i = 0;

    while (i < sections.length) {
        if (spherePattern.test(sections[i].title)) {
            var mergedLines = [];
            while (i < sections.length && spherePattern.test(sections[i].title)) {
                mergedLines.push("@@SPHERE@@" + sections[i].title);
                for (var j = 0; j < sections[i].lines.length; j++) {
                    mergedLines.push(sections[i].lines[j]);
                }
                i++;
            }
            result.push({ title: "Spheres", lines: mergedLines });
        } else {
            result.push(sections[i]);
            i++;
        }
    }

    return result;
}

/**
 * The spoiler log's "Settings" section is renamed "Seed Overview" for
 * display. The "Seed" line - wherever it lives in the raw log, whether
 * that's inside Settings already or off by itself in its own top-level
 * section (e.g. under the log's title header) - is pulled out and
 * placed at the very top of Seed Overview, above Moon Requirement. If
 * pulling it out leaves its original section with no real content,
 * that section is dropped entirely rather than shown as an empty tab,
 * so there's no separate "just the Seed" tab anymore.
 */
function relabelSeedOverviewSection(sections) {
    var settingsIdx = -1;
    for (var s = 0; s < sections.length; s++) {
        if (sections[s].title === "Settings") {
            settingsIdx = s;
            break;
        }
    }
    if (settingsIdx !== -1) {
        sections[settingsIdx].title = "Seed Overview";
    }

    var seedLine = null;
    var seedSectionIdx = -1;
    var seedLineIdx = -1;
    for (var s2 = 0; s2 < sections.length && seedLine === null; s2++) {
        var lines = sections[s2].lines;
        for (var i = 0; i < lines.length; i++) {
            if (/^\s*Seed\s*:/i.test(lines[i])) {
                seedLine = lines[i];
                seedSectionIdx = s2;
                seedLineIdx = i;
                break;
            }
        }
    }

    if (seedLine === null) {
        return;
    }

    sections[seedSectionIdx].lines.splice(seedLineIdx, 1);

    if (settingsIdx !== -1) {
        sections[settingsIdx].lines.unshift(seedLine);
    }

    if (seedSectionIdx !== settingsIdx) {
        var hasContent = sections[seedSectionIdx].lines.some(function(l) {
            return l.trim() !== "";
        });
        if (!hasContent) {
            sections.splice(seedSectionIdx, 1);
        }
    }
}

/**
 * Removes the standalone "Moon Rock Keys" section entirely. Each Moon
 * Rock Key moon already shows up in "Moon Placements by Final
 * Location" with a "(<Kingdom>'s Moon Rock Key)" tag added inline (see
 * buildSpoilerModel), so the separate page is redundant.
 */
function removeMoonRockKeysSection(sections) {
    for (var i = sections.length - 1; i >= 0; i--) {
        if (sections[i].title === "Moon Rock Keys") {
            sections.splice(i, 1);
        }
    }
}

/**
 * Moves the "Final Objective" section's content to the bottom of Seed
 * Overview (with a blank-line separator), rewording it to the new
 * standard phrasing if it matches the old pattern, then removes the
 * standalone "Final Objective" tab entirely.
 */
function mergeFinalObjectiveIntoSeedOverview(sections) {
    var finalIdx = -1;
    var overviewIdx = -1;
    for (var s = 0; s < sections.length; s++) {
        if (sections[s].title === "Final Objective") {
            finalIdx = s;
        }
        if (sections[s].title === "Seed Overview") {
            overviewIdx = s;
        }
    }
    if (finalIdx === -1) {
        return;
    }

    var rawLines = sections[finalIdx].lines.filter(function(l) {
        return l.trim() !== "";
    });

    // Reword the old "Proven" explanation line to the new phrasing if present.
    for (var i = 0; i < rawLines.length; i++) {
        if (/Cloud Kingdom and Wedding Hall Checkpoint.*reachable after the suggested path/i.test(rawLines[i])) {
            rawLines[i] = "The final kingdom (Cloud Kingdom) and Wedding Hall Checkpoint are reachable along the suggested path.";
        }
    }

    // Collapse into a single combined block (rather than 3 separate lines)
    // so it renders as one plain-text entry instead of 3 separate group
    // headers in Seed Overview.
    var finalLines = rawLines.length > 0 ? [rawLines.join(" — ")] : [];

    if (overviewIdx !== -1) {
        if (sections[overviewIdx].lines.length > 0) {
            sections[overviewIdx].lines.push("");
        }
        sections[overviewIdx].lines = sections[overviewIdx].lines.concat(finalLines);
    }

    sections.splice(finalIdx, 1);
}

/**
 * Merges "Kingdom Order" and "Moon Requirements by Kingdom" into a
 * single "Moon Requirements" section (kept as the 2nd tab), listing
 * each kingdom in play order together with its moon requirement. The
 * two original tabs are removed.
 */
function mergeMoonRequirementsInOrder(sections) {
    var orderIdx = -1;
    var reqIdx = -1;
    for (var s = 0; s < sections.length; s++) {
        if (sections[s].title === "Kingdom Order") {
            orderIdx = s;
        }
        if (sections[s].title === "Moon Requirements by Kingdom") {
            reqIdx = s;
        }
    }
    if (orderIdx === -1 && reqIdx === -1) {
        return;
    }

    var orderLines = orderIdx !== -1 ? sections[orderIdx].lines : [];
    var reqLines = reqIdx !== -1 ? sections[reqIdx].lines : [];

    // Build a lookup of kingdom name -> moon requirement text from the
    // "Moon Requirements by Kingdom" section (lines like "  Cascade Kingdom: 7 moons").
    var reqByKingdom = {};
    var startingKingdomLine = null;
    for (var i = 0; i < reqLines.length; i++) {
        var line = reqLines[i];
        var m = line.match(/^\s*([^:]+?)\s*:\s*(.+)$/);
        if (!m) {
            continue;
        }
        if (/^STARTING KINGDOM$/i.test(m[1].trim())) {
            startingKingdomLine = m[2].trim();
            continue;
        }
        reqByKingdom[normalizeGroupTitle(m[1].trim())] = m[2].trim();
    }

    var mergedLines = [];

    // Preserve the "Starting Location" line from Kingdom Order, if present.
    var startingLocText = null;
    for (var j = 0; j < orderLines.length; j++) {
        var startMatch = orderLines[j].match(/^\s*Starting Location\s*:\s*(.+)$/i);
        if (startMatch) {
            startingLocText = startMatch[1].trim();
            break;
        }
    }
    if (!startingLocText && startingKingdomLine) {
        startingLocText = startingKingdomLine;
    }
    if (startingLocText) {
        mergedLines.push("Starting Location: " + startingLocText);
        mergedLines.push("");
    }

    // Walk the numbered kingdom order list, appending each kingdom's
    // moon requirement (when known) after its name. Numbering is
    // dropped since these are already presented in play order.
    var numberedPattern = /^\s*\d+\.\s+(.+)$/;
    for (var k = 0; k < orderLines.length; k++) {
        var orderLine = orderLines[k];
        var nm = orderLine.match(numberedPattern);
        if (!nm) {
            continue;
        }
        var kingdomText = nm[1].trim();

        var choiceMatch = kingdomText.match(/^(.+?)\s+OR\s+(.+?)\s*\(player choice\)$/i);
        if (choiceMatch) {
            var nameA = choiceMatch[1].trim();
            var nameB = choiceMatch[2].trim();
            var reqA = reqByKingdom[normalizeGroupTitle(nameA)];
            var reqB = reqByKingdom[normalizeGroupTitle(nameB)];
            mergedLines.push("@@CHOICEGROUP@@" + nameA + " OR " + nameB + " (player choice)");
            mergedLines.push(nameA + ": " + (reqA ? reqA : "\u2014"));
            mergedLines.push(nameB + ": " + (reqB ? reqB : "\u2014"));
        } else {
            var reqText = reqByKingdom[normalizeGroupTitle(kingdomText)];
            mergedLines.push(kingdomText + ": " + (reqText ? reqText : "\u2014"));
        }
    }

    var mergedSection = { title: "Moon Requirements", lines: mergedLines };

    // Replace whichever of the two original sections comes first with
    // the merged section, and remove the other one (and keep position
    // as the 2nd tab, matching where "Kingdom Order" used to sit).
    var insertAt = orderIdx !== -1 ? orderIdx : reqIdx;
    var toRemove = [orderIdx, reqIdx].filter(function(x) { return x !== -1; }).sort(function(a, b) { return b - a; });
    for (var r = 0; r < toRemove.length; r++) {
        sections.splice(toRemove[r], 1);
    }
    sections.splice(insertAt, 0, mergedSection);
}

/**
 * Moves the "Suggested Progress Path" section's raw diagnostic content
 * to the bottom of the "Spheres" (Intended Progress Path) section, then
 * removes the standalone "Suggested Progress Path" tab.
 */
function mergeSuggestedProgressPathIntoSpheres(sections) {
    var pathIdx = -1;
    var spheresIdx = -1;
    for (var s = 0; s < sections.length; s++) {
        if (sections[s].title === "Suggested Progress Path") {
            pathIdx = s;
        }
        if (sections[s].title === "Spheres") {
            spheresIdx = s;
        }
    }
    if (pathIdx === -1) {
        return;
    }

    var pathLines = sections[pathIdx].lines.slice();

    if (spheresIdx !== -1) {
        if (sections[spheresIdx].lines.length > 0) {
            sections[spheresIdx].lines.push("");
        }
        sections[spheresIdx].lines = sections[spheresIdx].lines.concat(pathLines);
    }

    sections.splice(pathIdx, 1);
}

/**
 * Hides the "Enemy/Capture Assignment" tab entirely when the
 * "Changed placements" list is just "(none)" - meaning no
 * enemy/capture placements were actually randomized away from
 * vanilla for this seed, so there's nothing worth showing.
 */
function removeEmptyEnemyCaptureAssignmentSection(sections) {
    for (var i = sections.length - 1; i >= 0; i--) {
        if (sections[i].title !== "Enemy/Capture Assignment") {
            continue;
        }
        var lines = sections[i].lines;
        var changedIdx = -1;
        for (var j = 0; j < lines.length; j++) {
            if (/^\s*Changed placements/i.test(lines[j])) {
                changedIdx = j;
                break;
            }
        }
        if (changedIdx === -1) {
            continue;
        }
        var nextMeaningful = null;
        for (var k = changedIdx + 1; k < lines.length; k++) {
            if (lines[k].trim() !== "") {
                nextMeaningful = lines[k].trim();
                break;
            }
        }
        if (nextMeaningful !== null && /^\(none\)$/i.test(nextMeaningful)) {
            sections.splice(i, 1);
        }
    }
}

/**
 * Display-name renames applied to section titles as a final pass.
 */
var SPOILER_SECTION_RENAMES = {
    "Entrance Randomizer": "Loading Zones",
    "Moon Placements by Final Location": "Final Moon Placements",
    "Critical Path Moon Placements": "Critical Moon Placements",
    "Spheres": "Intended Progress Path"
};

function renameSpoilerSections(sections) {
    for (var i = 0; i < sections.length; i++) {
        if (SPOILER_SECTION_RENAMES.hasOwnProperty(sections[i].title)) {
            sections[i].title = SPOILER_SECTION_RENAMES[sections[i].title];
        }
    }
}

/**
 * Converts a section title into a snake/lowercase icon key by
 * stripping all non-alphanumeric characters, e.g. "Intended Progress
 * Path" -> "intendedprogresspath". Used to auto-assign each sidebar
 * tab an icon from img/spoiler, named after the tab's own title.
 */
function sectionTitleToIconKey(title) {
    return title.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function showSpoilerSection(idx) {
    if (!spoilerSections[idx]) {
        return;
    }
    wsnd.play("UiCursor");
    spoilerActiveIndex = idx;
    var listItems = document.getElementsByClassName('spoiler-section-item');
    for (var i = 0; i < listItems.length; i++) {
        listItems[i].className = "spoiler-section-item";
    }
    if (listItems[idx]) {
        listItems[idx].className = "spoiler-section-item active";
    }

    var searchBox = document.getElementById('spoiler-search');
    if (searchBox) {
        searchBox.value = "";
    }

    renderSpoilerSection(spoilerSections[idx]);

    var contentEl = document.getElementById('spoiler-content');
    contentEl.scrollTop = 0;
}

/**
 * Finds the index of a colon that actually separates a key from a
 * value, as opposed to a colon that's part of a "::" code-style
 * identifier (e.g. "ForestWorldWoodsStage::entrance::Foo") or that
 * sits inside a parenthetical aside. Returns -1 if no such colon
 * exists.
 */
function findRealColonIndex(line) {
    var depth = 0;
    for (var i = 0; i < line.length; i++) {
        var ch = line.charAt(i);
        if (ch === "(") {
            depth++;
        } else if (ch === ")") {
            if (depth > 0) { depth--; }
        } else if (ch === ":" && depth === 0) {
            if (line.charAt(i + 1) === ":" ) {
                i++;
                continue;
            }
            if (line.charAt(i - 1) === ":") {
                continue;
            }
            return i;
        }
    }
    return -1;
}

/**
 * Splits a single spoiler-log line into a {key, value} pair.
 *
 * Priority matters here: many moon names themselves contain a colon
 * (e.g. "Taking Notes: Around the Well"), so a naive first-colon split
 * would slice those names in half. Lines that use " @ " (moon entries
 * of the form "<Moon> - <Kingdom> @ <Check>") are resolved first by
 * splitting on the LAST " @ ", then further splitting the left half on
 * its LAST " - " to separate the moon name (key) from its source
 * kingdom (value). The check name itself is intentionally dropped here
 * so the row just reads "<Moon>" -> "<Kingdom>".
 *
 * Plain "Label: value" colon-splitting is only trusted at the
 * top (unindented) level, where it reliably means settings/labels
 * ("Seed: 123", "Kingdom Unlocked: Sand Kingdom"). Indented lines skip
 * generic colon-splitting entirely — otherwise moon names like "Taking
 * Notes: In the Fog (Cascade Kingdom)", which are plain list items,
 * would get mangled — except for the narrow "Kingdom: N moons" shape,
 * which is safe because a moon name is never followed directly by a
 * number.
 */
function splitSpoilerEntry(line, isIndented) {
    var atIdx = line.lastIndexOf(" @ ");
    if (atIdx > 0 && atIdx < line.length - 3) {
        var beforeAt = line.substring(0, atIdx).trim();
        var checkName = line.substring(atIdx + 3).trim();
        if (beforeAt !== "" && checkName !== "") {
            var dashIdx = beforeAt.lastIndexOf(" - ");
            if (dashIdx > 0) {
                var moonName = beforeAt.substring(0, dashIdx).trim();
                var source = beforeAt.substring(dashIdx + 3).trim();
                if (moonName !== "" && source !== "") {
                    return { key: moonName, value: source, moon: moonName, source: source, check: checkName };
                }
            }
            return { key: beforeAt, value: checkName };
        }
    }

    if (!isIndented) {
        var colonIdx = findRealColonIndex(line);
        if (colonIdx > 0 && colonIdx < line.length - 1) {
            var key = line.substring(0, colonIdx).trim();
            var value = line.substring(colonIdx + 1).trim();
            if (key !== "" && value !== "") {
                return { key: key, value: value };
            }
        }
    } else {
        var numericColonMatch = line.match(/^([^:()]+):\s*(\d.*)$/);
        if (numericColonMatch) {
            return { key: numericColonMatch[1].trim(), value: numericColonMatch[2].trim() };
        }
    }

    var arrowSeps = [" <-> ", " -> ", " => ", " — ", " – "];
    for (var a = 0; a < arrowSeps.length; a++) {
        var sepIdx = line.indexOf(arrowSeps[a]);
        if (sepIdx > 0) {
            var k2 = line.substring(0, sepIdx).trim();
            var v2 = line.substring(sepIdx + arrowSeps[a].length).trim();
            if (k2 !== "" && v2 !== "") {
                return { key: k2, value: v2 };
            }
        }
    }

    var pipeIdx = line.indexOf("|");
    if (pipeIdx > 0 && pipeIdx < line.length - 1) {
        var k3 = line.substring(0, pipeIdx).trim();
        var v3 = line.substring(pipeIdx + 1).trim();
        if (k3 !== "" && v3 !== "") {
            return { key: k3, value: v3 };
        }
    }

    return null;
}

/**
 * Turns a raw block of spoiler-log lines into a structured model.
 *
 * Classification uses the ORIGINAL indentation as the primary signal,
 * matching how these logs are actually written: unindented lines are
 * section/group headers (kingdom names, sphere titles, "New Areas:"
 * style labels), while indented lines are the entries under them.
 * A line only becomes a group header if it has no separator AND sits
 * at the top indentation level — an indented plain-text line (like a
 * sphere's "Cap Kingdom - Scenario 3") becomes a plain list item
 * instead of an oversized banner.
 */
/**
 * Recognized kingdom/world names used throughout SMO randomizer spoiler
 * logs. Used to relabel lines like "Taking Notes: Around the Well
 * (Cascade Kingdom)" as "Taking Notes: Around the Well  →  Cascade
 * Kingdom", which reads more clearly than a trailing parenthetical,
 * especially once a line has been pulled out of its section context
 * (e.g. via search/filtering).
 */
/**
 * Ground-truth moon name -> home kingdom lookup, generated from the
 * game's ShineDB moon table. Used to correct/verify the kingdom shown
 * for each moon in the spoiler log viewer, since the raw spoiler text
 * isn't always a reliable source (and this stays right even if a log's
 * own wording is off). Falls back to the log's own text when a moon
 * name isn't found here (e.g. costume unlocks, which aren't moons).
 */
var MOON_HOME_KINGDOM = {
    "'Round-the-World Tourist": "Sand Kingdom",
    "2D Boost from Bullet Bill": "Mushroom Kingdom",
    "A Butterfly's Treasure": "Lost Kingdom",
    "A Fine Detail on the Glass": "Seaside Kingdom",
    "A Light Next to the Lighthouse": "Seaside Kingdom",
    "A Propeller Pillar's Secret": "Lost Kingdom",
    "A Relaxing Dance": "Seaside Kingdom",
    "A Request from the Mayor": "Metro Kingdom",
    "A Rumble Under the Arena Floor": "Bowser's Kingdom",
    "A Rumble from the Sandy Floor": "Sand Kingdom",
    "A Rumble on the Seaside Floor": "Seaside Kingdom",
    "A Strong Simmer": "Luncheon Kingdom",
    "A Successful Repair Job": "Lake Kingdom",
    "A Swing on Top of a Swing": "Moon Kingdom",
    "A Tourist in Mushroom Kingdom!": "Mushroom Kingdom",
    "A Tourist in the Cascade Kingdom": "Cascade Kingdom",
    "A Tourist in the Luncheon Kingdom!": "Luncheon Kingdom",
    "A Tourist in the Metro Kingdom!": "Metro Kingdom",
    "A Tourist in the Moon Kingdom!": "Moon Kingdom",
    "A Traditional Festival!": "Metro Kingdom",
    "A Treasure Made from Coins": "Wooded Kingdom",
    "Above a High Cliff": "Cascade Kingdom",
    "Above a Strange Neighborhood": "Sand Kingdom",
    "Above the Clouds": "Wooded Kingdom",
    "Above the Freezing Fishing Pond": "Snow Kingdom",
    "Above the Iron Mountain Path": "Wooded Kingdom",
    "Above the Parasol: Catch!": "Seaside Kingdom",
    "Above the Poison Swamp": "Bowser's Kingdom",
    "Across the Floating Isles": "Cascade Kingdom",
    "Across the Gusty Bridges": "Cascade Kingdom",
    "Across the Mysterious Clouds": "Cascade Kingdom",
    "Aglow in the Jungle": "Lost Kingdom",
    "Aim! Poke!": "Seaside Kingdom",
    "Alcove Behind the Pillars of Magma": "Luncheon Kingdom",
    "Alcove in the Ruins": "Sand Kingdom",
    "All the Cracks Are Fixed": "Luncheon Kingdom",
    "Along the Cliff Face": "Moon Kingdom",
    "Among the Five Cactuses": "Sand Kingdom",
    "An Extreme Simmer": "Luncheon Kingdom",
    "An Invisible Gleam": "Sand Kingdom",
    "Around the Barrier Wall": "Moon Kingdom",
    "Arrival at Rabbit Ridge!": "Dark Side",
    "At the Base of the Lighthouse": "Seaside Kingdom",
    "Atop a Blustery Arch": "Snow Kingdom",
    "Atop a Column in a Row": "Luncheon Kingdom",
    "Atop a Propeller Pillar": "Lost Kingdom",
    "Atop a Wall Among the Clouds": "Cascade Kingdom",
    "Atop the Highest Tower": "Sand Kingdom",
    "Atop the Jutting Crag": "Luncheon Kingdom",
    "Atop the Tall Tree": "Wooded Kingdom",
    "Avoiding Fuzzies Inside the Wall": "Lost Kingdom",
    "Back Way Up the Mountain": "Wooded Kingdom",
    "Bassist on Board!": "Metro Kingdom",
    "Battle in Bubblaine: Rematch": "Mushroom Kingdom",
    "Battle with the Lord of Lightning!": "Ruined Kingdom",
    "Beach Valleyball: Champ": "Seaside Kingdom",
    "Beach Valleyball: Hero of the Beach!": "Seaside Kingdom",
    "Behind Snowy Mountain": "Snow Kingdom",
    "Behind the Big Wall": "Bowser's Kingdom",
    "Behind the Floodgate": "Lake Kingdom",
    "Behind the Rock Wall": "Wooded Kingdom",
    "Behind the Tall Wall: Poke, Poke!": "Bowser's Kingdom",
    "Behind the Waterfall": "Cascade Kingdom",
    "Below Breakdown Road": "Wooded Kingdom",
    "Below the Cliff's Edge": "Lost Kingdom",
    "Bench Friends": "Metro Kingdom",
    "Beneath the Rolling Vegetables": "Luncheon Kingdom",
    "Beneath the Roots of the Moving Tree": "Wooded Kingdom",
    "Big Broodal Battle": "Bowser's Kingdom",
    "Big Jump: Escape!": "Metro Kingdom",
    "Big Pot on the Volcano: Dive In!": "Luncheon Kingdom",
    "Binding Band Returned": "Sand Kingdom",
    "Bird Traveling Over the Lake": "Lake Kingdom",
    "Bird Traveling Over the Ocean": "Seaside Kingdom",
    "Bird Traveling in the City": "Metro Kingdom",
    "Bird Traveling in the Fog": "Cap Kingdom",
    "Bird Traveling in the Park": "Metro Kingdom",
    "Bird Traveling the Desert": "Sand Kingdom",
    "Bird Traveling the Forest": "Wooded Kingdom",
    "Bird Traveling the Wastes": "Sand Kingdom",
    "Blowing and Sliding": "Snow Kingdom",
    "Blowup at Mount Volbono: Rematch": "Mushroom Kingdom",
    "Bon Appétit, Captain Toad!": "Luncheon Kingdom",
    "Bonjour, Dorrie!": "Seaside Kingdom",
    "Bonneter Blockade": "Cap Kingdom",
    "Bottom of the Waterfall Basin": "Cascade Kingdom",
    "Bowser's Castle Treasure Vault": "Bowser's Kingdom",
    "Bowser's Kingdom Master Cup": "Bowser's Kingdom",
    "Bowser's Kingdom Regular Cup": "Bowser's Kingdom",
    "Bowser's Kingdom Time Challenge 1": "Bowser's Kingdom",
    "Bowser's Kingdom Timer Challenge 2": "Bowser's Kingdom",
    "Breakdown Road: Final Challenge!": "Dark Side",
    "Breakdown Road: Hurry!": "Dark Side",
    "Broodals Over the Lake": "Lake Kingdom",
    "Bubblaine Northern Reaches": "Seaside Kingdom",
    "Bullet Bill Breakthrough": "Sand Kingdom",
    "Bullet Billding": "Metro Kingdom",
    "By the Babbling Brook in Deep Woods": "Wooded Kingdom",
    "By the Cannon Pointed at the Big Pot": "Luncheon Kingdom",
    "Cap Kingdom Master Cup": "Cap Kingdom",
    "Cap Kingdom Regular Cup": "Cap Kingdom",
    "Cap Kingdom Timer Challenge 1": "Cap Kingdom",
    "Cap Kingdom Timer Challenge 2": "Cap Kingdom",
    "Captain Toad is Chilly!": "Snow Kingdom",
    "Captain Toad on the Dark Side!": "Dark Side",
    "Cascade Kingdom Master Cup": "Cascade Kingdom",
    "Cascade Kingdom Regular Cup": "Cascade Kingdom",
    "Cascade Kingdom Timer Challenge 1": "Cascade Kingdom",
    "Cascade Kingdom Timer Challenge 2": "Cascade Kingdom",
    "Caught Hopping Near the Ship!": "Cap Kingdom",
    "Caught Hopping at Bowser's Castle!": "Bowser's Kingdom",
    "Caught Hopping at Glass Palace": "Seaside Kingdom",
    "Caught Hopping at Peach's Castle!": "Mushroom Kingdom",
    "Caught Hopping at the Volcano!": "Luncheon Kingdom",
    "Caught Hopping at the Waterfall!": "Cascade Kingdom",
    "Caught Hopping in the Desert!": "Sand Kingdom",
    "Caught Hopping in the Forest!": "Wooded Kingdom",
    "Caught Hopping in the Jungle!": "Lost Kingdom",
    "Caught Hopping in the Snow!": "Snow Kingdom",
    "Caught Hopping on a Building!": "Metro Kingdom",
    "Caught Hopping on the Moon!": "Moon Kingdom",
    "Caught on a Big Horn": "Ruined Kingdom",
    "Caught on the Giant Horn": "Bowser's Kingdom",
    "Caught on the Iron Fence": "Bowser's Kingdom",
    "Cave Gardening": "Lost Kingdom",
    "Caveman Cave-Fan": "Cascade Kingdom",
    "Celebrating in the Streets!": "Metro Kingdom",
    "Center of Hexagon Tower": "Bowser's Kingdom",
    "Center of the Galaxy": "Moon Kingdom",
    "Charging Through an Army": "Ruined Kingdom",
    "Chasing Klepto": "Lost Kingdom",
    "Cheep Cheep Crossing": "Lake Kingdom",
    "Chomp Through the Rocks": "Cascade Kingdom",
    "City Gardening: Building Planter": "Metro Kingdom",
    "City Gardening: Plaza Planter": "Metro Kingdom",
    "City Gardening: Rooftop Planter": "Metro Kingdom",
    "City Hall Lost & Found": "Metro Kingdom",
    "Cliffside Treasure Chest": "Moon Kingdom",
    "Climb Up the Cascading Magma": "Luncheon Kingdom",
    "Climb the Cheese Rocks": "Luncheon Kingdom",
    "Climb the Cliff to Get the Nut": "Wooded Kingdom",
    "Climb the Wooden Tower": "Bowser's Kingdom",
    "Colossal Ruins: Dash! Jump!": "Sand Kingdom",
    "Cookatiel Showdown!": "Luncheon Kingdom",
    "Corner of the Magma Swamp": "Luncheon Kingdom",
    "Courtyard Chest Trap": "Mushroom Kingdom",
    "Cracked Nut on a Crumbling Tower": "Wooded Kingdom",
    "Crossing Lines": "Metro Kingdom",
    "Crossing the Cloud Sea": "Cloud Kingdom",
    "Crossing to the Magma": "Luncheon Kingdom",
    "Dancing with New Friends": "Sand Kingdom",
    "Danger Sign": "Cap Kingdom",
    "Dashing Above and Beyond!": "Snow Kingdom",
    "Dashing Above the Clouds": "Bowser's Kingdom",
    "Dashing Over Cold Water!": "Snow Kingdom",
    "Dashing Through the Clouds": "Bowser's Kingdom",
    "Deep Woods Treasure Trap": "Wooded Kingdom",
    "Deep in the Cold, Cold Water": "Snow Kingdom",
    "Deep, Deep Down": "Lake Kingdom",
    "Defend the Secret Flower Field!": "Wooded Kingdom",
    "Desert Gardening: Plaza Seed": "Sand Kingdom",
    "Desert Gardening: Ruins Seed": "Sand Kingdom",
    "Desert Gardening: Seed on the Cliff": "Sand Kingdom",
    "Digging in the...Cloud?": "Cloud Kingdom",
    "Dinosaur Nest: Big Cleanup!": "Cascade Kingdom",
    "Dinosaur Nest: Running Wild!": "Cascade Kingdom",
    "Diving from the Big Pot!": "Luncheon Kingdom",
    "Dizzying Heights": "Metro Kingdom",
    "Doctor in the House": "Moon Kingdom",
    "Dorrie-Back Rider": "Lake Kingdom",
    "Down Inside the Big Screen": "Metro Kingdom",
    "Down and Back Breakdown Road": "Wooded Kingdom",
    "Down and Up the Spinning Tower": "Bowser's Kingdom",
    "Drummer on Board!": "Metro Kingdom",
    "Dust-Up in New Donk City: Rematch": "Mushroom Kingdom",
    "Edge of the Galaxy": "Moon Kingdom",
    "Elevator Blind Spot": "Wooded Kingdom",
    "Elevator Escalation": "Wooded Kingdom",
    "Employees Only": "Sand Kingdom",
    "End of the Hidden Passage": "Lake Kingdom",
    "Enjoying the View of Forgotten Isle": "Lost Kingdom",
    "Entrance to Shiveria": "Snow Kingdom",
    "Even More Walking on Ice!": "Snow Kingdom",
    "Excavate 'n' Search the Cheese Rocks": "Luncheon Kingdom",
    "Exploring for Treasure": "Wooded Kingdom",
    "Exterminate the Ogres!": "Bowser's Kingdom",
    "Extremely Hot Bath": "Lost Kingdom",
    "Fire in the Cave": "Wooded Kingdom",
    "Fishing in the Glacier!": "Snow Kingdom",
    "Fishing in the Oasis": "Sand Kingdom",
    "Fishing(?) in Bowser's Castle": "Bowser's Kingdom",
    "Flooding Pipeway": "Wooded Kingdom",
    "Flooding Pipeway Ceiling Secret": "Wooded Kingdom",
    "Flower Road Reach": "Wooded Kingdom",
    "Flower Road Run": "Wooded Kingdom",
    "Flower Thieves of Sky Garden": "Wooded Kingdom",
    "Fly Through the Narrow Valley": "Seaside Kingdom",
    "Fly to the Edge of the Fog": "Cap Kingdom",
    "Fly to the Treasure Chest and Back": "Moon Kingdom",
    "Flying Far Away from Gusty Bridges": "Cascade Kingdom",
    "Flying Over the Lava Islands": "Luncheon Kingdom",
    "Fog-Shrouded Platform": "Cap Kingdom",
    "Forever Onward, Captain Toad!": "Mushroom Kingdom",
    "Forgotten in the Holding Room": "Snow Kingdom",
    "Fork Flickin' Detour": "Luncheon Kingdom",
    "Fork Flickin' to the Summit": "Luncheon Kingdom",
    "Found Behind Bars!": "Bowser's Kingdom",
    "Found at Peach's Castle! Good Dog!": "Mushroom Kingdom",
    "Found in the Park! Good Dog!": "Metro Kingdom",
    "Found in the Sand! Good Dog!": "Sand Kingdom",
    "Found on the Beach! Good Dog!": "Seaside Kingdom",
    "Found on the Moon, Good Dog!": "Moon Kingdom",
    "Found with Bowser's Kingdom Art": "Bowser's Kingdom",
    "Found with Cap Kingdom Art": "Cap Kingdom",
    "Found with Dark Side Art 1": "Dark Side",
    "Found with Dark Side Art 10": "Dark Side",
    "Found with Dark Side Art 2": "Dark Side",
    "Found with Dark Side Art 3": "Dark Side",
    "Found with Dark Side Art 4": "Dark Side",
    "Found with Dark Side Art 5": "Dark Side",
    "Found with Dark Side Art 6": "Dark Side",
    "Found with Dark Side Art 7": "Dark Side",
    "Found with Dark Side Art 8": "Dark Side",
    "Found with Dark Side Art 9": "Dark Side",
    "Found with Lake Kingdom Art": "Lake Kingdom",
    "Found with Luncheon Kingdom Art": "Luncheon Kingdom",
    "Found with Metro Kingdom Art": "Metro Kingdom",
    "Found with Moon Kingdom Art": "Moon Kingdom",
    "Found with Mushroom Kingdom Art": "Mushroom Kingdom",
    "Found with Sand Kingdom Art": "Sand Kingdom",
    "Found with Seaside Kingdom Art": "Seaside Kingdom",
    "Found with Snow Kingdom Art": "Snow Kingdom",
    "Found with Wooded Kingdom Art": "Wooded Kingdom",
    "Free Parking: Leap of Faith": "Metro Kingdom",
    "Free Parking: Rooftop Hop": "Metro Kingdom",
    "Freezing Water Near the Ceiling": "Snow Kingdom",
    "Freezing Waterway: Hidden Room": "Sand Kingdom",
    "Frog-Jumping Above the Fog": "Cap Kingdom",
    "Frog-Jumping from the Top Deck": "Cap Kingdom",
    "From Crates in the Moat": "Bowser's Kingdom",
    "From Inside a Bright Stone": "Luncheon Kingdom",
    "From a Crack in the Hard Ground": "Luncheon Kingdom",
    "From a Crate in the Ruins": "Sand Kingdom",
    "From the Broken Pillar": "Lake Kingdom",
    "From the Side Above the Castle Gate": "Bowser's Kingdom",
    "Fruit Feast Under Siege": "Dark Side",
    "Fruit Feast in the Magma Swamp": "Dark Side",
    "Fruit Feast on the Sinking Island": "Dark Side",
    "Full-Throttle Scooting!": "Metro Kingdom",
    "Gap in the Ocean Trench": "Seaside Kingdom",
    "Gardening for Toad: Field Seed": "Mushroom Kingdom",
    "Gardening for Toad: Garden Seed": "Mushroom Kingdom",
    "Gardening for Toad: Lake Seed": "Mushroom Kingdom",
    "Gardening for Toad: Pasture Seed": "Mushroom Kingdom",
    "Get Some Rest, Captain Toad": "Lost Kingdom",
    "Girder Sandwich": "Metro Kingdom",
    "Glass Palace Treasure Chest": "Seaside Kingdom",
    "Glittering Above the Pool": "Metro Kingdom",
    "Glowing in the Deep Woods": "Wooded Kingdom",
    "Gobbling Fruit with Yoshi": "Mushroom Kingdom",
    "Golden Turnip Recipe 1": "Luncheon Kingdom",
    "Golden Turnip Recipe 2": "Luncheon Kingdom",
    "Golden Turnip Recipe 3": "Luncheon Kingdom",
    "Good Evening, Captain Toad!": "Cap Kingdom",
    "Good Job, Captain Toad!": "Seaside Kingdom",
    "Good Morning, Captain Toad!": "Cascade Kingdom",
    "Good to See You, Captain Toad!": "Bowser's Kingdom",
    "Goomba Tower Assembly": "Sand Kingdom",
    "Grow a Flower Garden": "Mushroom Kingdom",
    "Guarded by a Colossal Fossil": "Cascade Kingdom",
    "Guitarist on Board!": "Metro Kingdom",
    "Hang Your Hat on the Fountain": "Sand Kingdom",
    "Hanging Between Buildings": "Metro Kingdom",
    "Hanging from a High-Rise": "Metro Kingdom",
    "Hat-and-Seek in the Snow": "Snow Kingdom",
    "Hat-and-Seek: Among the Food": "Luncheon Kingdom",
    "Hat-and-Seek: In the City": "Metro Kingdom",
    "Hat-and-Seek: In the Crowd": "Metro Kingdom",
    "Hat-and-Seek: In the Sand": "Sand Kingdom",
    "Hat-and-Seek: Mushroom Kingdom": "Mushroom Kingdom",
    "Herding Sheep Above the Forest Fog": "Wooded Kingdom",
    "Herding Sheep at Peach's Castle": "Mushroom Kingdom",
    "Herding Sheep in the Dunes": "Sand Kingdom",
    "Herding Sheep on the Iron Bridge": "Wooded Kingdom",
    "Hey Out There, Captain Toad!": "Wooded Kingdom",
    "Hidden Among the Push-Blocks": "Cap Kingdom",
    "Hidden Chasm Passage": "Cascade Kingdom",
    "Hidden Corridor Under the Floor": "Bowser's Kingdom",
    "Hidden Room in the Flowing Sands": "Sand Kingdom",
    "Hidden Room in the Inverted Pyramid": "Sand Kingdom",
    "Hidden in a Sunken Hat": "Cap Kingdom",
    "Hidden in the Scrap": "Metro Kingdom",
    "Hidden on the Side of the Cliff": "Moon Kingdom",
    "High Over the Crowd": "Metro Kingdom",
    "High Up in the Cave": "Wooded Kingdom",
    "High Up on a Rock Wall": "Wooded Kingdom",
    "High, High Above the Clouds": "Cloud Kingdom",
    "High-Altitude Spinning": "Snow Kingdom",
    "High-Flying Leap": "Lake Kingdom",
    "Hot, Hot, Hot from the Campfire": "Wooded Kingdom",
    "How Do They Take Out the Trash?": "Metro Kingdom",
    "How You Doin', Captain Toad?": "Metro Kingdom",
    "Hurry and Stretch": "Seaside Kingdom",
    "I Feel Underdressed": "Lake Kingdom",
    "I Met a Lake Cheep Cheep!": "Lake Kingdom",
    "I Met a Pokio!": "Bowser's Kingdom",
    "I Met a Snow Cheep Cheep!": "Snow Kingdom",
    "I Met a Tropical Wiggler!": "Lost Kingdom",
    "I Met an Uproot!": "Wooded Kingdom",
    "I'm not Cold!": "Snow Kingdom",
    "Ice Cave Treasure": "Sand Kingdom",
    "Ice Floe Swimming": "Snow Kingdom",
    "Ice-Dodging Goomba Stack": "Snow Kingdom",
    "Iceburn Circuit Class A": "Snow Kingdom",
    "Iceburn Circuit Class S": "Snow Kingdom",
    "Icy Jump Challenge": "Snow Kingdom",
    "In a Hole in the Magma": "Moon Kingdom",
    "In the Ancient Treasure Chest": "Ruined Kingdom",
    "In the Skies Above the Canyon": "Sand Kingdom",
    "Infiltrate Bowser's Castle!": "Bowser's Kingdom",
    "Inside a Block Is a Hard Place": "Sand Kingdom",
    "Inside a Block at the Gate": "Bowser's Kingdom",
    "Inside a Block in the Castle": "Bowser's Kingdom",
    "Inside a Rock in the Forest": "Wooded Kingdom",
    "Inside an Iron Girder": "Metro Kingdom",
    "Inside the Busted Fossil": "Cascade Kingdom",
    "Inside the Rising Stone Pillar": "Lost Kingdom",
    "Inside the Rotating Maze": "Metro Kingdom",
    "Inside the Stone Cage": "Lost Kingdom",
    "Into the Flowing Sands": "Sand Kingdom",
    "Invader in Bowser's Castle": "Bowser's Kingdom",
    "Invader in the Sky Garden": "Wooded Kingdom",
    "Invisible Road: Danger!": "Wooded Kingdom",
    "Invisible Road: Hidden Room": "Wooded Kingdom",
    "Invisible Road: Rush!": "Dark Side",
    "Invisible Road: Secret!": "Dark Side",
    "Is This an Ingredient Too?!": "Luncheon Kingdom",
    "Island in the Poison Swamp": "Sand Kingdom",
    "Island of Salt Floating in the Lava": "Luncheon Kingdom",
    "It Popped Out of the Ice": "Snow Kingdom",
    "Jammin' in the Luncheon Kingdom": "Luncheon Kingdom",
    "Jammin' in the Metro Kingdom": "Metro Kingdom",
    "Jammin' in the Mushroom Kingdom": "Mushroom Kingdom",
    "Jammin' in the Sand Kingdom": "Sand Kingdom",
    "Jammin' in the Wooded Kingdom": "Wooded Kingdom",
    "Jaxi Driver": "Sand Kingdom",
    "Jaxi Reunion!": "Sand Kingdom",
    "Jaxi Stunt Driving": "Sand Kingdom",
    "Jizo All in a Row": "Bowser's Kingdom",
    "Jizo and the Hidden Room": "Bowser's Kingdom",
    "Jizo's Big Adventure": "Bowser's Kingdom",
    "Jump 'n' Swim in the Freezing Water": "Snow Kingdom",
    "Jump Down to the Top of a Tree": "Lost Kingdom",
    "Jump Onto the Transparent Lift": "Sand Kingdom",
    "Jump, Grab, Cling, and Climb": "Lake Kingdom",
    "Jump, Grab, and Climb Some More": "Lake Kingdom",
    "Jump-Rope Genius": "Metro Kingdom",
    "Jump-Rope Hero": "Metro Kingdom",
    "Jumping High as a Frog": "Moon Kingdom",
    "Jumping from Flag to Flag": "Bowser's Kingdom",
    "Just a Hat, Skip, and a Jump": "Cascade Kingdom",
    "King of the Cube!": "Cloud Kingdom",
    "Knocking Down the Nice Frame": "Bowser's Kingdom",
    "Lake Fishing": "Lake Kingdom",
    "Lake Gardening: Spiky Passage Seed": "Lake Kingdom",
    "Lake Kingdom Master Cup": "Lake Kingdom",
    "Lake Kingdom Regular Cup": "Lake Kingdom",
    "Lake Kingdom Timer Challenge 1": "Lake Kingdom",
    "Lake Kingdom Timer Challenge 2": "Lake Kingdom",
    "Lanterns on the Gear Steps": "Luncheon Kingdom",
    "Left at the Café?": "Metro Kingdom",
    "Let's Go Swimming, Captain Toad!": "Lake Kingdom",
    "Light from the Ceiling": "Mushroom Kingdom",
    "Light the Far-Off Lanterns": "Luncheon Kingdom",
    "Light the Lantern on the Small Island": "Luncheon Kingdom",
    "Light the Two Flames": "Luncheon Kingdom",
    "Lighthouse Leaper": "Seaside Kingdom",
    "Line It Up, Blow It Up": "Lost Kingdom",
    "Long Journey's End": "Darker Side",
    "Looking Back in the Dark Waterway": "Seaside Kingdom",
    "Looking Back on the Flower Road": "Snow Kingdom",
    "Looking Down on the Goombas": "Wooded Kingdom",
    "Loose-Tile Trackdown": "Mushroom Kingdom",
    "Lost Kingdom Master Cup": "Lost Kingdom",
    "Lost Kingdom Regular Cup": "Lost Kingdom",
    "Lost Kingdom Timer Challenge": "Lost Kingdom",
    "Lost in the Luggage": "Sand Kingdom",
    "Lost in the Tall Trees": "Wooded Kingdom",
    "Love Above the Lava": "Luncheon Kingdom",
    "Love at Peach's Castle": "Mushroom Kingdom",
    "Love at the Edge of the Desert": "Sand Kingdom",
    "Love by the Lake": "Lake Kingdom",
    "Love by the Seaside": "Seaside Kingdom",
    "Love in the Forest Ruins": "Wooded Kingdom",
    "Love in the Heart of the Desert": "Sand Kingdom",
    "Luncheon Kingdom Slots": "Luncheon Kingdom",
    "Luncheon Kingdom Timer Challenge 1": "Luncheon Kingdom",
    "Luncheon Kingdom Timer Challenge 2": "Luncheon Kingdom",
    "Luncheon Kingdom Timer Challenge 3": "Luncheon Kingdom",
    "Luncheon Kingdom: Master Cup": "Luncheon Kingdom",
    "Luncheon Kingdom: Regular Cup": "Luncheon Kingdom",
    "Lurking in the Pillar's Shadow": "Luncheon Kingdom",
    "Magma Narrow Path": "Luncheon Kingdom",
    "Magma Swamp: Floating and Sinking": "Luncheon Kingdom",
    "Make the Secret Flower Field Bloom": "Wooded Kingdom",
    "Mario Signs His Name": "Metro Kingdom",
    "Mechanic: Repairs Complete!": "Luncheon Kingdom",
    "Merci, Dorrie!": "Seaside Kingdom",
    "Metro Kingdom Master Cup": "Metro Kingdom",
    "Metro Kingdom Regular Cup": "Metro Kingdom",
    "Metro Kingdom Slots": "Metro Kingdom",
    "Metro Kingdom Timer Challenge 1": "Metro Kingdom",
    "Metro Kingdom Timer Challenge 2": "Metro Kingdom",
    "Metro Kingdom Timer Challenge 3": "Metro Kingdom",
    "Mighty Leap from the Palm Tree!": "Sand Kingdom",
    "Moon Kingdom Master Cup": "Moon Kingdom",
    "Moon Kingdom Regular Cup": "Moon Kingdom",
    "Moon Kingdom Timer Challenge 1": "Moon Kingdom",
    "Moon Kingdom Timer Challenge 2": "Moon Kingdom",
    "Moon Quiz: Amazing!": "Moon Kingdom",
    "Moon Shards Under Siege": "Metro Kingdom",
    "Moon Shards in the Cold Room": "Snow Kingdom",
    "Moon Shards in the Forest": "Wooded Kingdom",
    "Moon Shards in the Jungle": "Lost Kingdom",
    "Moon Shards in the Lake": "Lake Kingdom",
    "Moon Shards in the Sand": "Sand Kingdom",
    "Moon Shards in the Sea": "Seaside Kingdom",
    "Moon Shards in the Snow": "Snow Kingdom",
    "Moon Shards on the Moon": "Moon Kingdom",
    "More Walking in the Desert!": "Sand Kingdom",
    "Motor Scooter Daredevil!": "Metro Kingdom",
    "Motor Scooter: Escape!": "Metro Kingdom",
    "Multi Moon Atop the Falls": "Cascade Kingdom",
    "Mushroom Kingdom Master Cup": "Mushroom Kingdom",
    "Mushroom Kingdom Regular Cup": "Mushroom Kingdom",
    "Mushroom Kingdom Time Challenge": "Mushroom Kingdom",
    "Mysterious Flying Object": "Moon Kingdom",
    "Navigating Giant Swings": "Moon Kingdom",
    "New Donk City's Pest Problem": "Metro Kingdom",
    "Next to Glasses Bridge": "Cap Kingdom",
    "Next to the Stone Arch": "Cascade Kingdom",
    "Nice Shot with the Chain Chomp!": "Cascade Kingdom",
    "Nut Hidden in the Fog": "Wooded Kingdom",
    "Nut Planted in the Tower": "Wooded Kingdom",
    "Ocean Quiz: Good!": "Seaside Kingdom",
    "Ocean-Bottom Maze: Hidden Room": "Seaside Kingdom",
    "Ocean-Bottom Maze: Treasure": "Seaside Kingdom",
    "Off the Beaten Wire": "Metro Kingdom",
    "On Top of a Tall, Tall Roof": "Luncheon Kingdom",
    "On Top of the Cannon": "Moon Kingdom",
    "On Top of the Rubble": "Cascade Kingdom",
    "On Top of the Spinning Tower": "Bowser's Kingdom",
    "On Top of the Stone Archway": "Sand Kingdom",
    "On a Tree in the Swamp": "Lost Kingdom",
    "On the Cliff Overlooking the Beach": "Seaside Kingdom",
    "On the Eastern Pillar": "Sand Kingdom",
    "On the Giant Bowser Statue's Nose": "Bowser's Kingdom",
    "On the Lakeshore": "Lake Kingdom",
    "On the Leaning Pillar": "Sand Kingdom",
    "On the Lone Pillar": "Sand Kingdom",
    "On the Mountain Road": "Lost Kingdom",
    "On the North Pillar": "Sand Kingdom",
    "On the Statue's Tail": "Sand Kingdom",
    "One Man's Trash...": "Metro Kingdom",
    "Our First Power Moon": "Cascade Kingdom",
    "Our Secret Little Room": "Lake Kingdom",
    "Out of a Crate in the City": "Metro Kingdom",
    "Outside the Rotating Maze": "Metro Kingdom",
    "Over the Cliff's Edge": "Wooded Kingdom",
    "Over the Fuzzies, Above the Swamp": "Lost Kingdom",
    "Overlooking a Bunch of Ingredients": "Luncheon Kingdom",
    "Overlooking the Desert Town": "Sand Kingdom",
    "Past the Chasm Lifts": "Cascade Kingdom",
    "Past the Moving Wall": "Bowser's Kingdom",
    "Past the Peculiar Pipes": "Wooded Kingdom",
    "Path to the Secret Flower Field": "Wooded Kingdom",
    "Peach in Bowser's Kingdom": "Bowser's Kingdom",
    "Peach in the Cap Kingdom": "Cap Kingdom",
    "Peach in the Cascade Kingdom": "Cascade Kingdom",
    "Peach in the Cloud Kingdom": "Cloud Kingdom",
    "Peach in the Lake Kingdom": "Lake Kingdom",
    "Peach in the Lost Kingdom": "Lost Kingdom",
    "Peach in the Luncheon Kingdom": "Luncheon Kingdom",
    "Peach in the Metro Kingdom": "Metro Kingdom",
    "Peach in the Moon Kingdom": "Moon Kingdom",
    "Peach in the Ruined Kingdom": "Ruined Kingdom",
    "Peach in the Sand Kingdom": "Sand Kingdom",
    "Peach in the Seaside Kingdom": "Seaside Kingdom",
    "Peach in the Snow Kingdom": "Snow Kingdom",
    "Peach in the Wooded Kingdom": "Wooded Kingdom",
    "Peeking Out from Under the Bridge": "Lost Kingdom",
    "Perched on the Castle Roof": "Mushroom Kingdom",
    "Picture Match: A Stellar Goomba": "Cloud Kingdom",
    "Picture Match: A Stellar Mario!": "Mushroom Kingdom",
    "Picture Match: Basically Mario": "Mushroom Kingdom",
    "Picture Match: Basically a Goomba": "Cloud Kingdom",
    "Piled on the Salt": "Luncheon Kingdom",
    "Poke the Wooden Tower": "Bowser's Kingdom",
    "Poke! Roll!": "Seaside Kingdom",
    "Poking Your Nose by the Great Gate": "Bowser's Kingdom",
    "Poking Your Nose in the Plaster Wall": "Bowser's Kingdom",
    "Poking the Turret Wall": "Bowser's Kingdom",
    "Pops Out of the Tail": "Mushroom Kingdom",
    "Poster Cleanup": "Sand Kingdom",
    "Powering Up the Power Plant": "Metro Kingdom",
    "Powering Up the Station": "Metro Kingdom",
    "Precision Rolling": "Cap Kingdom",
    "Princess Peach, Home Again!": "Mushroom Kingdom",
    "Push-Block Peril": "Cap Kingdom",
    "Pushing Through the Crowd": "Metro Kingdom",
    "RC Car Champ!": "Metro Kingdom",
    "RC Car Pro!": "Metro Kingdom",
    "Rapid Ascent on Hot Springs Island": "Seaside Kingdom",
    "Reaching Pitchblack Island": "Metro Kingdom",
    "Remotely Captured Car": "Metro Kingdom",
    "Rewiring the Neighborhood": "Metro Kingdom",
    "Ride the Jetstream": "Seaside Kingdom",
    "Road to Sky Garden": "Wooded Kingdom",
    "Roll On and On": "Cap Kingdom",
    "Rolling Rock by the Falls": "Cascade Kingdom",
    "Rolling Rock in the Deep Woods": "Wooded Kingdom",
    "Rolling Rock in the Woods": "Wooded Kingdom",
    "Rolling Rock on the Battlefield": "Ruined Kingdom",
    "Rolling Rock on the Moon": "Moon Kingdom",
    "Rooftop of the Water Plaza": "Lake Kingdom",
    "Roulette Tower: Climbed": "Ruined Kingdom",
    "Roulette Tower: Stopped": "Ruined Kingdom",
    "Rumble in Crumbleden: Rematch": "Mushroom Kingdom",
    "Running the Flower Road": "Snow Kingdom",
    "Sand Kingdom Master Cup": "Sand Kingdom",
    "Sand Kingdom Regular Cup": "Sand Kingdom",
    "Sand Kingdom Slots": "Sand Kingdom",
    "Sand Kingdom Timer Challenge 1": "Sand Kingdom",
    "Sand Kingdom Timer Challenge 2": "Sand Kingdom",
    "Sand Kingdom Timer Challenge 3": "Sand Kingdom",
    "Sand Quiz: Wonderful!": "Sand Kingdom",
    "Scaling Pitchblack Mountain": "Metro Kingdom",
    "Scene of Crossing the Poison Swamp": "Bowser's Kingdom",
    "Sea Gardening: Canyon Seed": "Seaside Kingdom",
    "Sea Gardening: Hot-Spring Seed": "Seaside Kingdom",
    "Sea Gardening: Inlet Seed": "Seaside Kingdom",
    "Sea Gardening: Ocean Trench Seed": "Seaside Kingdom",
    "Searching Hexagon Tower": "Bowser's Kingdom",
    "Searching the Frog Pond": "Cap Kingdom",
    "Seaside Kingdom Master Cup": "Seaside Kingdom",
    "Seaside Kingdom Regular Cup": "Seaside Kingdom",
    "Seaside Kingdom Time Challenge 1": "Seaside Kingdom",
    "Seaside Kingdom Time Challenge 2": "Seaside Kingdom",
    "Seaside Kingdom Timer Challenge 3": "Seaside Kingdom",
    "Secret 2D Treasure": "Mushroom Kingdom",
    "Secret Girder Tunnel!": "Metro Kingdom",
    "Secret Path to Bowser's Castle!": "Bowser's Kingdom",
    "Secret Path to Bubblaine!": "Seaside Kingdom",
    "Secret Path to Fossil Falls!": "Cascade Kingdom",
    "Secret Path to Lake Lamode!": "Lake Kingdom",
    "Secret Path to Mount Volbono!": "Luncheon Kingdom",
    "Secret Path to New Donk City!": "Metro Kingdom",
    "Secret Path to Peach's Castle!": "Mushroom Kingdom",
    "Secret Path to Shiveria!": "Snow Kingdom",
    "Secret Path to Tostarena!": "Sand Kingdom",
    "Secret Path to the Steam Gardens!": "Wooded Kingdom",
    "Secret of the Inverted Mural": "Sand Kingdom",
    "Secret of the Mural": "Sand Kingdom",
    "Secrets of the Frog Pond": "Cap Kingdom",
    "Sewer Treasure": "Metro Kingdom",
    "Sharpshooting Under Siege": "Metro Kingdom",
    "Shh! It's a Shortcut!": "Seaside Kingdom",
    "Shining Above the Moon": "Moon Kingdom",
    "Shining in the Snow in Town": "Snow Kingdom",
    "Shining on High": "Snow Kingdom",
    "Shopping Near Peach's Castle": "Mushroom Kingdom",
    "Shopping at Bowser's Castle": "Bowser's Kingdom",
    "Shopping in Bonneton": "Cap Kingdom",
    "Shopping in Bubblaine": "Seaside Kingdom",
    "Shopping in Fossil Falls": "Cascade Kingdom",
    "Shopping in Honeylune Ridge": "Moon Kingdom",
    "Shopping in Lake Lamode": "Lake Kingdom",
    "Shopping in Mount Volbono": "Luncheon Kingdom",
    "Shopping in New Donk City": "Metro Kingdom",
    "Shopping in Shiveria": "Snow Kingdom",
    "Shopping in Steam Gardens": "Wooded Kingdom",
    "Shopping in Tostarena": "Sand Kingdom",
    "Shopping on Forgotten Isle": "Lost Kingdom",
    "Showdown at Bowser's Castle": "Bowser's Kingdom",
    "Showdown on the Inverted Pyramid": "Sand Kingdom",
    "Sinking Colossal Ruins: Hurry!": "Sand Kingdom",
    "Skimming the Poison Tide": "Cap Kingdom",
    "Skull Sign in the Transparent Maze": "Sand Kingdom",
    "Slip Behind the Ice": "Snow Kingdom",
    "Slip Through the Nesting Spot": "Seaside Kingdom",
    "Slipping Through the Poison Tide": "Cap Kingdom",
    "Small Bird in Bowser's Castle": "Bowser's Kingdom",
    "Smart Bombing": "Bowser's Kingdom",
    "Sneaking Around in the Crater": "Moon Kingdom",
    "Snow Kingdom Master Cup": "Snow Kingdom",
    "Snow Kingdom Regular Cup": "Snow Kingdom",
    "Snow Kingdom Timer Challenge 1": "Snow Kingdom",
    "Snow Kingdom Timer Challenge 2": "Snow Kingdom",
    "Snow Kingdom Timer Challenge 3": "Snow Kingdom",
    "Snowline Circuit Class S": "Snow Kingdom",
    "Soaring Over Forgotten Isle!": "Lost Kingdom",
    "Sphynx Over Bowser's Castle": "Bowser's Kingdom",
    "Sphynx Traveling to the Waterfall": "Cascade Kingdom",
    "Sphynx in the City": "Metro Kingdom",
    "Sphynx's Hidden Vault": "Moon Kingdom",
    "Sphynx's Treasure Vault": "Sand Kingdom",
    "Spin the Hat, Get a Prize": "Cap Kingdom",
    "Spinning Above the Clouds": "Snow Kingdom",
    "Spinning Athletics End Goal": "Luncheon Kingdom",
    "Spinning-Platforms Treasure": "Wooded Kingdom",
    "Squirming Under Ice": "Snow Kingdom",
    "Stack Up Above the Wall": "Bowser's Kingdom",
    "Stacked-Up Ice Climb": "Snow Kingdom",
    "Stepping Over the Gears": "Luncheon Kingdom",
    "Stone Wall Circuit": "Bowser's Kingdom",
    "Strange Neighborhood": "Sand Kingdom",
    "Stretch and Traverse the Jungle": "Lost Kingdom",
    "Stretch on the Side Path": "Seaside Kingdom",
    "Stretching Your Legs": "Wooded Kingdom",
    "Struggle in Steam Gardens: Rematch": "Mushroom Kingdom",
    "Sunken Star in the Sea of Clouds": "Mushroom Kingdom",
    "Sunken Treasure in the Cloud Sea": "Seaside Kingdom",
    "Sunken Treasure in the Moat": "Bowser's Kingdom",
    "Super-Secret Zipper": "Lake Kingdom",
    "Surprise Clown!": "Metro Kingdom",
    "Surrounded by Tall Mountains": "Luncheon Kingdom",
    "Swaying in the Breeze": "Metro Kingdom",
    "Swing Around Secret Flower Field": "Wooded Kingdom",
    "Swinging Scaffolding: Break!": "Metro Kingdom",
    "Swinging Scaffolding: Jump!": "Metro Kingdom",
    "Taking Notes in the Sea": "Seaside Kingdom",
    "Taking Notes with a Spinning Throw": "Bowser's Kingdom",
    "Taking Notes: Around the Well": "Mushroom Kingdom",
    "Taking Notes: Between Spinies": "Bowser's Kingdom",
    "Taking Notes: Big Pot Swim": "Luncheon Kingdom",
    "Taking Notes: Dive and Swim": "Lake Kingdom",
    "Taking Notes: Hurry Upward": "Cascade Kingdom",
    "Taking Notes: In Low Gravity": "Moon Kingdom",
    "Taking Notes: In the Cliffside": "Lake Kingdom",
    "Taking Notes: In the Fog": "Cap Kingdom",
    "Taking Notes: In the Folding Screen": "Bowser's Kingdom",
    "Taking Notes: In the Private Room": "Metro Kingdom",
    "Taking Notes: In the Wall Painting": "Sand Kingdom",
    "Taking Notes: Jump on the Palm": "Sand Kingdom",
    "Taking Notes: Ocean Surface Dash": "Seaside Kingdom",
    "Taking Notes: Ocean-Bottom Maze": "Seaside Kingdom",
    "Taking Notes: On Top of the Wall": "Wooded Kingdom",
    "Taking Notes: On the Moon's Surface": "Moon Kingdom",
    "Taking Notes: On the Wall": "Bowser's Kingdom",
    "Taking Notes: Running Down": "Sand Kingdom",
    "Taking Notes: Snow Path Dash": "Snow Kingdom",
    "Taking Notes: Spinning Athletics": "Luncheon Kingdom",
    "Taking Notes: Stretch and Shrink": "Lost Kingdom",
    "Taking Notes: Stretching": "Wooded Kingdom",
    "Taking Notes: Swimming in Magma": "Luncheon Kingdom",
    "Taking Notes: Up and Down": "Cloud Kingdom",
    "Taxi Flying Through Bonneton": "Cap Kingdom",
    "Taxi Flying Through Forgotten Isle": "Lost Kingdom",
    "Taxi Flying Through Lake Lamode": "Lake Kingdom",
    "Thanks for the Charge!": "Wooded Kingdom",
    "Thanks, Captain Toad!": "Moon Kingdom",
    "The Back Canyon: Excavate!": "Seaside Kingdom",
    "The Bound Bowl Grand Prix": "Snow Kingdom",
    "The Broodals Are After Some Cookin'": "Luncheon Kingdom",
    "The Bullet Bill Maze: Break Through!": "Sand Kingdom",
    "The Bullet Bill Maze: Side Path": "Sand Kingdom",
    "The Caged Gold": "Lost Kingdom",
    "The Forgotten Treasure": "Cap Kingdom",
    "The Glass Is Half Full!": "Seaside Kingdom",
    "The Gusty Barrier": "Snow Kingdom",
    "The Hard Rock in Deep Woods": "Wooded Kingdom",
    "The Hole in the Desert": "Sand Kingdom",
    "The Hot Spring Seal": "Seaside Kingdom",
    "The Ice Wall Barrier": "Snow Kingdom",
    "The Icicle Barrier": "Snow Kingdom",
    "The Invisible Maze": "Sand Kingdom",
    "The Lighthouse Seal": "Seaside Kingdom",
    "The Lurker Under the Stone": "Sand Kingdom",
    "The Mummy Army's Curse": "Ruined Kingdom",
    "The Nut 'Round the Corner": "Wooded Kingdom",
    "The Nut Under the Observation Deck": "Wooded Kingdom",
    "The Nut at the Dead End": "Wooded Kingdom",
    "The Nut in the Red Maze": "Wooded Kingdom",
    "The Nut in the Robot Storeroom": "Wooded Kingdom",
    "The Nut that Grew on the Tall Fence": "Wooded Kingdom",
    "The Rooftop Lantern": "Luncheon Kingdom",
    "The Seal Above the Canyon": "Seaside Kingdom",
    "The Shining Fruit": "Lost Kingdom",
    "The Shiverian Treasure Chest": "Snow Kingdom",
    "The Sixth Face": "Cloud Kingdom",
    "The Snowy Mountain Barrier": "Snow Kingdom",
    "The Sphynx's Underwater Vault": "Seaside Kingdom",
    "The Spinning Maze: Open!": "Seaside Kingdom",
    "The Spinning Maze: Search!": "Seaside Kingdom",
    "The Stone Pillar Seal": "Seaside Kingdom",
    "The Tall Rock Shelf in the Deep Ocean": "Seaside Kingdom",
    "The Tip of a White Spire": "Moon Kingdom",
    "The Treasure Chest in the Veggies": "Luncheon Kingdom",
    "The Treasure of Jaxi Ruins": "Sand Kingdom",
    "Third Courtyard Outskirts": "Bowser's Kingdom",
    "Through the Freezing Waterway": "Sand Kingdom",
    "Toad Defender": "Mushroom Kingdom",
    "Top of a Dune": "Sand Kingdom",
    "Totally Classic!": "Mushroom Kingdom",
    "Treasure Beneath the Cheese Rocks": "Luncheon Kingdom",
    "Treasure Chest in the Narrow Valley": "Seaside Kingdom",
    "Treasure Inside the Turret": "Bowser's Kingdom",
    "Treasure Trap Hidden in the Inlet": "Seaside Kingdom",
    "Treasure Under the Cliff": "Cascade Kingdom",
    "Treasure in the Ice Wall": "Snow Kingdom",
    "Treasure in the Spiky Waterway": "Lake Kingdom",
    "Treasure of the Lava Islands": "Luncheon Kingdom",
    "Treasure of the Waterfall Basin": "Cascade Kingdom",
    "Trumpeter on Board!": "Metro Kingdom",
    "Tucked Away Inside the Tunnel": "Wooded Kingdom",
    "Tussle in Tostarena: Rematch": "Mushroom Kingdom",
    "Twist 'n' Turn-Up Treasure": "Lost Kingdom",
    "Under a Dangerous Ceiling": "Seaside Kingdom",
    "Under the Big One's Brim": "Cap Kingdom",
    "Under the Bowser Statue": "Moon Kingdom",
    "Under the Cheese Rocks": "Luncheon Kingdom",
    "Under the Ground": "Cascade Kingdom",
    "Under the Meat Plateau": "Luncheon Kingdom",
    "Under the Mummy's Curse": "Sand Kingdom",
    "Under the Old Electrical Pole": "Cascade Kingdom",
    "Underground Jizo": "Bowser's Kingdom",
    "Underground Treasure Chest": "Sand Kingdom",
    "Underwater Highway East: Explore!": "Seaside Kingdom",
    "Underwater Highway Tunnel": "Seaside Kingdom",
    "Underwater Highway West: Explore!": "Seaside Kingdom",
    "Unzip the Chasm": "Lake Kingdom",
    "Up in the Rafters": "Moon Kingdom",
    "Up on the Big Screen": "Metro Kingdom",
    "Upon the Broken Arch": "Ruined Kingdom",
    "Vanishing Road Challenge": "Dark Side",
    "Vanishing Road Rush": "Dark Side",
    "Vaulting Up a High-Rise": "Metro Kingdom",
    "Very Nice Shot with the Chain Chomp!": "Cascade Kingdom",
    "Volcano Cave Cruisin'": "Luncheon Kingdom",
    "Volcano Cave and Mysterious Clouds": "Luncheon Kingdom",
    "Wading in the Cloud Sea": "Seaside Kingdom",
    "Walking on Clouds": "Wooded Kingdom",
    "Walking on Ice!": "Snow Kingdom",
    "Walking on the Moon!": "Moon Kingdom",
    "Walking on the Moon: Again!": "Moon Kingdom",
    "Walking the Desert!": "Sand Kingdom",
    "Wandering Cactus": "Sand Kingdom",
    "Wandering in the Fog": "Wooded Kingdom",
    "Water Pooling in the Crevasse": "Snow Kingdom",
    "Waves of Poison: Hop to It!": "Lake Kingdom",
    "Waves of Poison: Hoppin' Over": "Lake Kingdom",
    "Welcome Back, Jaxi!": "Sand Kingdom",
    "What Shines Inside the Glass": "Seaside Kingdom",
    "What the Waves Left Behind": "Seaside Kingdom",
    "What's in the Box?": "Lake Kingdom",
    "Where the Birds Gather": "Sand Kingdom",
    "Where the Transparent Platforms End": "Sand Kingdom",
    "Who Piled Garbage on This?": "Metro Kingdom",
    "Wooded Kingdom Master Cup": "Wooded Kingdom",
    "Wooded Kingdom Regular Cup": "Wooded Kingdom",
    "Wooded Kingdom Timer Challenge 1": "Wooded Kingdom",
    "Wooded Kingdom Timer Challenge 2": "Wooded Kingdom",
    "Wooded Kingdom Timer Challenge 3": "Wooded Kingdom",
    "Wrecked Rock Block": "Lost Kingdom",
    "Wriggling on the Sandy Bottom": "Seaside Kingdom",
    "Yoshi Under Siege": "Dark Side",
    "Yoshi on the Sinking Island": "Dark Side",
    "Yoshi's All Filled Up!": "Mushroom Kingdom",
    "Yoshi's Feast in the Sea of Clouds": "Mushroom Kingdom",
    "Yoshi's Magma Swamp": "Dark Side",
    "Yoshi's Second Helping!": "Mushroom Kingdom",
    "You're Quite a Catch, Captain Toad!": "Sand Kingdom"
};

/**
 * Moon names flagged ShineFlag_Multi in ShineDB (multi-moons, which
 * count for 3 toward the moon requirement). Used to mark multi-moons
 * in the spoiler log viewer's kingdom-group entries.
 */
var MOON_IS_MULTI = {
    "A Traditional Festival!": true,
    "Arrival at Rabbit Ridge!": true,
    "Battle in Bubblaine: Rematch": true,
    "Battle with the Lord of Lightning!": true,
    "Big Pot on the Volcano: Dive In!": true,
    "Blowup at Mount Volbono: Rematch": true,
    "Broodals Over the Lake": true,
    "Cookatiel Showdown!": true,
    "Defend the Secret Flower Field!": true,
    "Dust-Up in New Donk City: Rematch": true,
    "Flower Thieves of Sky Garden": true,
    "Long Journey's End": true,
    "Multi Moon Atop the Falls": true,
    "New Donk City's Pest Problem": true,
    "Rumble in Crumbleden: Rematch": true,
    "Showdown at Bowser's Castle": true,
    "Showdown on the Inverted Pyramid": true,
    "Struggle in Steam Gardens: Rematch": true,
    "The Bound Bowl Grand Prix": true,
    "The Glass Is Half Full!": true,
    "The Hole in the Desert": true,
    "Tussle in Tostarena: Rematch": true
};

var KNOWN_KINGDOM_NAMES = [
    "Cap Kingdom", "Cascade Kingdom", "Sand Kingdom", "Lake Kingdom",
    "Wooded Kingdom", "Cloud Kingdom", "Lost Kingdom", "Metro Kingdom",
    "Snow Kingdom", "Seaside Kingdom", "Luncheon Kingdom", "Ruined Kingdom",
    "Bowser's Kingdom", "Moon Kingdom", "Mushroom Kingdom",
    "Dark Side", "Darker Side"
];

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

var kingdomParenPattern = new RegExp(
    "^(.+?)\\s*\\((" + KNOWN_KINGDOM_NAMES.map(escapeRegExp).join("|") + ")\\)(.*)$"
);

/**
 * Turns "<Name> (<Kingdom>)<optional trailing bracket/paren info>" into
 * "<Name>  →  <Kingdom><trailing info>". Only fires when the kingdom
 * parenthetical is immediately followed by either nothing, or another
 * bracket/paren (e.g. "(Cascade Kingdom) (Frog)" or "(Cascade Kingdom)
 * [in Cold Room]") - never when it's followed by ordinary prose (e.g.
 * "(Wooded Kingdom) through Cap Kingdom Frog Pond Entrance"), since that
 * text isn't just a kingdom label and shouldn't be rearranged.
 */
function labelCheckKingdom(text) {
    var m = text.match(kingdomParenPattern);
    if (!m) {
        return text;
    }
    var name = m[1].trim();
    var kingdom = m[2];
    var rest = m[3];
    if (name === "") {
        return text;
    }
    if (rest !== "" && !/^\s*[\(\[]/.test(rest)) {
        return text;
    }
    return name + "  →  " + kingdom + rest;
}

/**
 * Reduces a moon's "source" text down to just its home kingdom, dropping
 * any trailing parenthetical detail (e.g. "Mushroom Kingdom (Puzzle Part
 * (Metro Kingdom))" -> "Mushroom Kingdom", "Dark Side (Ground Pound)" ->
 * "Dark Side"). Sources with no parenthetical are returned unchanged.
 */
function extractKingdomOnly(source) {
    var parenIdx = source.indexOf(" (");
    if (parenIdx > 0) {
        return source.substring(0, parenIdx).trim();
    }
    return source;
}

/**
 * Returns the trailing parenthetical detail from a moon's "source" text,
 * if any (e.g. "Mushroom Kingdom (Poison Piranha Plant)" -> " (Poison
 * Piranha Plant)", "Dark Side (Wall Jump)" -> " (Wall Jump)"). This is
 * where captures/abilities/puzzle-part info the log records for a moon
 * lives, so it's kept alongside the corrected kingdom name rather than
 * being dropped. Returns "" when there's no such detail.
 */
function extractExtraDetail(source) {
    var parenIdx = source.indexOf(" (");
    if (parenIdx > 0) {
        return source.substring(parenIdx).replace(/\[duplicate\]/gi, "[Dupe]");
    }
    return "";
}

/**
 * Strips a trailing "[...]" tag (e.g. "Long Jump [duplicate]" or "Long
 * Jump [Dupe]") off a capture/ability name before it's used to look up
 * an icon file. Without this, tagged items fail to match
 * CAPTURE_ICON_FILENAMES/ABILITY_ICON_FILENAMES and fall through to the
 * auto-generated filename fallback, which bakes the tag text into the
 * filename and points at an image that doesn't exist (a broken icon).
 */
function stripBracketTag(name) {
    return name ? name.replace(/\s*\[[^\]]*\]\s*$/, "").trim() : name;
}

/**
 * Normalizes a raw group-header line ("Cap Kingdom:", "Sphere 3", etc.)
 * down to a bare title for comparison, by trimming and dropping a
 * trailing colon.
 */
function normalizeGroupTitle(text) {
    return text.replace(/:\s*$/, "").trim();
}

/**
 * ---- Moon Placements by Location icons ----
 *
 * Base folder for the small icons shown next to "Moon Placements by
 * Location" rows.
 */
var SPOILER_ICON_BASE = "../../img/spoiler/";

/** Full spoiler-log kingdom name -> short icon key ("Cap Kingdom" -> "cap"). Matches the real filenames in img/spoiler. */
var KINGDOM_ICON_KEY = {
    "Cap Kingdom": "cap",
    "Cascade Kingdom": "cascade",
    "Sand Kingdom": "sand",
    "Lake Kingdom": "lake",
    "Wooded Kingdom": "wooded",
    "Cloud Kingdom": "cloud",
    "Lost Kingdom": "lost",
    "Metro Kingdom": "metro",
    "Snow Kingdom": "snow",
    "Seaside Kingdom": "seaside",
    "Luncheon Kingdom": "luncheon",
    "Ruined Kingdom": "ruined",
    "Bowser's Kingdom": "bowsers",
    "Moon Kingdom": "moon",
    "Mushroom Kingdom": "mushroom",
    "Dark Side": "dark",
    "Darker Side": "dark"
};

/**
 * "Art" icon corrections, used for the icon shown in front of every moon
 * (representing the kingdom the check is physically located in). Any
 * short key absent here uses its own name unchanged.
 */
var KINGDOM_ART_ICON_SWAP = {
    "cap": "moon",
    "sand": "bowsers",
    "wooded": "sand",
    "lake": "cascade",
    "metro": "lake",
    "seaside": "metro",
    "snow": "lost",
    "luncheon": "seaside",
    "bowsers": "sand",
    "moon": "wooded",
    "mushroom": "cap"
};

/** Dark Side's ten numbered "Art" areas each reuse another kingdom's visuals. */
var DARKSIDE_ART_ICON_MAP = {
    "1": "cascade",
    "2": "metro",
    "3": "mushroom",
    "4": "cloud",
    "5": "snow",
    "6": "seaside",
    "7": "lost",
    "8": "luncheon",
    "9": "lake",
    "10": "ruined"
};

function kingdomIconKey(kingdomName) {
    return KINGDOM_ICON_KEY[kingdomName] || null;
}

/** "Cascade Kingdom" -> "cascadepainting" (used for Painting Links rows). Returns null for unrecognized kingdoms. */
/** Full spoiler-log kingdom name -> exact painting icon filename (no extension), matching the real img/spoiler asset names. */
var PAINTING_ICON_FILENAMES = {
    "Cascade Kingdom": "CascadePainting",
    "Sand Kingdom": "SandPainting",
    "Lake Kingdom": "LakePainting",
    "Wooded Kingdom": "WoodedPainting",
    "Cloud Kingdom": "CloudPainting",
    "Lost Kingdom": "LostPainting",
    "Metro Kingdom": "MetroPainting",
    "Snow Kingdom": "SnowPainting",
    "Seaside Kingdom": "SeasidePainting",
    "Luncheon Kingdom": "LuncheonPainting",
    "Ruined Kingdom": "RuinedPainting",
    "Bowser's Kingdom": "BowserPainting",
    "Moon Kingdom": "MoonPainting",
    "Mushroom Kingdom": "MushroomPainting",
    "Cap Kingdom": "CapPainting",
    "Dark Side": "DarkSidePainting",
    "Darker Side": "DarkSidePainting"
};

function paintingIconKey(kingdomName) {
    return PAINTING_ICON_FILENAMES[kingdomName] || null;
}

/**
 * Pulls "<Kingdom Name>" and an optional trailing "[...]" tag out of a
 * Painting Links entry side like "Cascade Kingdom
 * (WaterfallWorldHomeStage::stage_change::Go::raw)" or "Luncheon
 * Kingdom (LavaWorldHomeStage::stage_change::Come::raw) [Free -
 * unlocked from the start]", dropping the internal stage-code
 * parenthetical entirely. Returns {kingdom: null, tag: ""} if the text
 * doesn't match the expected shape.
 */
function extractPaintingKingdomAndTag(text) {
    var m = text.match(/^(.+?)\s*\([^()]*\)\s*(\[[^\]]*\])?\s*$/);
    if (!m) {
        return { kingdom: null, tag: "" };
    }
    var tag = m[2] ? m[2].trim() : "";
    if (/^\[Free\b/i.test(tag)) {
        tag = "[Free on Game Start]";
    }
    return { kingdom: m[1].trim(), tag: tag ? "  " + tag : "" };
}

/** The 14 kingdoms that actually receive a Moon Rock Key (excludes Mushroom Kingdom, Dark Side, and Darker Side). */
var MOON_ROCK_KEY_KINGDOMS = [
    "Cap Kingdom", "Cascade Kingdom", "Sand Kingdom", "Lake Kingdom",
    "Wooded Kingdom", "Cloud Kingdom", "Lost Kingdom", "Metro Kingdom",
    "Snow Kingdom", "Seaside Kingdom", "Luncheon Kingdom", "Ruined Kingdom",
    "Bowser's Kingdom", "Moon Kingdom"
];

/**
 * Detects a Dark Side numbered "Art" area reference (e.g. "Dark Side Art
 * 3", "Art 7") in a piece of text and returns the short key of the
 * kingdom whose visuals that area reuses, per DARKSIDE_ART_ICON_MAP.
 */
function darkSideArtAreaIconKey(text) {
    var m = text && text.match(/\bArt\s*(\d{1,2})\b/i);
    if (!m) {
        return null;
    }
    return DARKSIDE_ART_ICON_MAP[m[1]] || null;
}

/**
 * Detects a "Found with <Kingdom> Art" check name (e.g. "Found with Cap
 * Kingdom Art") and returns the short icon key of the kingdom depicted in
 * that art piece (e.g. "cap"). These specific checks are the only ones
 * whose physical location visually reuses a different kingdom's assets,
 * per KINGDOM_ART_ICON_SWAP - every other check just uses its own
 * kingdom's icon unchanged.
 */
function artPieceDepictedIconKey(checkText) {
    var m = checkText && checkText.match(/^Found with (.+?) Art\b/i);
    if (!m) {
        return null;
    }
    return kingdomIconKey(m[1]);
}

/**
 * Extracts a bracketed ability/capture name from a moon's trailing detail
 * text, e.g. " (Wall Jump)" -> "Wall Jump". Returns "" if there isn't one.
 */
function extractParenName(extraDetail) {
    var m = extraDetail && extraDetail.match(/\(([^()]+)\)/);
    return m ? m[1].trim() : "";
}

/**
 * Extracts the full, balanced contents of a moon's trailing "(...)"
 * detail text, e.g. " (Binoculars, Chargin' Chuck, Puzzle Part (Metro
 * Kingdom))" -> "Binoculars, Chargin' Chuck, Puzzle Part (Metro
 * Kingdom)". Unlike extractParenName, this captures the whole outermost
 * parenthetical instead of stopping at the first nested ")" - needed for
 * Multi Moons that list several captures/abilities. Returns "" if there
 * isn't a balanced parenthetical.
 */
function extractOuterParenContent(extraDetail) {
    if (!extraDetail) {
        return "";
    }
    var start = extraDetail.indexOf("(");
    if (start === -1) {
        return "";
    }
    var depth = 0;
    for (var i = start; i < extraDetail.length; i++) {
        var ch = extraDetail.charAt(i);
        if (ch === "(") {
            depth++;
        } else if (ch === ")") {
            depth--;
            if (depth === 0) {
                return extraDetail.substring(start + 1, i);
            }
        }
    }
    return "";
}

/**
 * Splits a parenthetical's inner text on top-level commas only - i.e.
 * commas not nested inside another pair of parens - since some
 * capture names (e.g. "Puzzle Part (Metro Kingdom)") contain their own
 * parens as part of the name and must stay intact as one item.
 */
function splitTopLevelCommas(text) {
    if (!text) {
        return [];
    }
    var parts = [];
    var depth = 0;
    var current = "";
    for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === "(") {
            depth++;
        } else if (ch === ")") {
            depth--;
        }
        if (ch === "," && depth === 0) {
            parts.push(current.trim());
            current = "";
        } else {
            current += ch;
        }
    }
    if (current.trim() !== "") {
        parts.push(current.trim());
    }
    return parts;
}

/** Exact ability name -> icon filename (these don't follow one consistent pattern, e.g. "Ground Pound" -> "AbilityGP.png"). */
var ABILITY_ICON_FILENAMES = {
    "Neutral Throw": "AbilityNeutralThrow.png",
    "Up Throw": "AbilityUpThrow.png",
    "Down Throw": "AbilityDownThrow.png",
    "Spin Throw": "AbilitySpinThrow.png",
    "Vault": "AbilityVault.png",
    "Crouch": "AbilityCrouch.png",
    "Backflip": "AbilityBackflip.png",
    "Long Jump": "AbilityLongJump.png",
    "Roll": "AbilityRoll.png",
    "Roll Boost": "AbilityRollBoost.png",
    "Ground Pound": "AbilityGP.png",
    "Ground Pound Jump": "AbilityGPJump.png",
    "Dive": "AbilityDive.png",
    "Double Jump": "AbilityDoubleJump.png",
    "Triple Jump": "AbilityTripleJump.png",
    "Side Flip": "AbilitySideFlip.png",
    "Spin": "AbilitySpin.png",
    "Wall Jump": "AbilityWallJump.png",
    "Ledge Grab": "AbilityLedgeGrab.png",
    "Climb": "AbilityClimb.png",
    "Swing": "AbilitySwing.png",
    // --- Newer abilities (names match the spoiler log exactly) ---
    "Moon Kingdom Low Gravity": "AbilityMoonLowGravity.png",
    "Grab": "AbilityGrab.png",
    "Swim": "AbilitySwim.png",
    "Scooter Riding": "AbilityScooterRiding.png",
    "Jaxi Riding": "AbilityJaxiRiding.png",
    "Rocket Flower": "AbilityRocketFlower.png",
    "Talk to NPCs": "AbilityNPCTalking.png",
    "Enter 2D Pipes": "AbilityEnter2DPipes.png",
    "Scarecrows": "AbilityScarecrows.png",
    "P-Switches": "AbilityPSwitches.png",
    "Notes": "AbilityNotes.png",
    "Cappy Flowers": "AbilityCappyFlowers.png",
    // Health Upgrade moons (shown as an icon instead of "(Health Upgrade)" text)
    "Health Upgrade": "Healthupgrade.png"
};

/** Exact capture name -> icon filename (a few break the "capture" + lowercase pattern, e.g. "T-Rex" -> "trex.png", "Gushen" -> "gushen.png"). */
var CAPTURE_ICON_FILENAMES = {
    "Frog": "capturefrog.png",
    "Spark Pylon": "capturepylon.png",
    "Paragoomba": "captureparagoomba.png",
    "Chain Chomp": "capturechainchomp.png",
    "Big Chain Chomp": "capturebigchainchomp.png",
    "Broode's Chain Chomp": "capturegoldenchainchomp.png",
    "T-Rex": "capturetrex.png",
    "Binoculars": "capturebinoculars.png",
    "Bullet Bill": "capturebulletbill.png",
    "Moe-Eye": "capturemoe-eye.png",
    "Cactus": "capturecactus.png",
    "Goomba": "capturegoomba.png",
    "Knucklotec's Fist": "captureknucklotecsfist.png",
    "Mini Rocket": "capturerocket.png",
    "Glydon": "captureglydon.png",
    "Lakitu": "capturelakitu.png",
    "Zipper": "capturezipper.png",
    "Cheep Cheep": "capturecheepcheep.png",
    "Puzzle Part (Lake Kingdom)": "capturepuzzlepartlake.png",
    "Poison Piranha Plant": "capturepoisonpiranhaplant.png",
    "Uproot": "captureuproot.png",
    "Fire Bro": "capturefirebro.png",
    "Sherm": "capturesherm.png",
    "Coin Coffer": "capturecoincoffer.png",
    "Tree": "capturetree.png",
    "Boulder": "captureboulder.png",
    "Picture Match Part (Goomba)": "capturepicturematchpartgoomba.png",
    "Tropical Wiggler": "capturetropicalwiggler.png",
    "Pole": "capturepole.png",
    "Manhole": "capturemanhole.png",
    "Taxi": "capturetaxi.png",
    "RC Car": "capturerccar.png",
    "Ty-foo": "capturetyfoo.png",
    "Shiverian Racer": "captureshiverianracer.png",
    "Cheep Cheep (Snow Kingdom)": "capturesnowcheepcheep.png",
    "Gushen": "capturegushen.png",
    "Lava Bubble": "capturelavabubble.png",
    "Volbonan": "capturevolbonan.png",
    "Hammer Bro": "capturehammerbro.png",
    "Meat": "capturemeat.png",
    "Fire Piranha Plant": "capturefirepiranhaplant.png",
    "Pokio": "capturepokio.png",
    "Jizo": "capturejizo.png",
    "Bowser Statue": "capturebowserstatue.png",
    "Parabones": "captureparabones.png",
    "Banzai Bill": "capturebanzaibill.png",
    "Chargin' Chuck": "capturecharginchuck.png",
    "Bowser": "capturebowser.png",
    "Letter": "captureletters.png",
    "Puzzle Part (Metro Kingdom)": "capturepuzzlepartmetro.png",
    "Picture Match Part (Mario)": "capturepicturematchpartmario.png",
    "Yoshi": "captureyoshi.png"
};

/** "Side Flip" -> "AbilitySideFlip.png" (falls back to an auto-built name for anything not in the exact table above). */
function abilityIconName(name) {
    if (ABILITY_ICON_FILENAMES[name]) {
        return ABILITY_ICON_FILENAMES[name];
    }
    var pascal = name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).map(function(w) {
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join("");
    return "Ability" + pascal + ".png";
}

/** "Banzai Bill" -> "capturebanzaibill.png" (falls back to an auto-built name for anything not in the exact table above). */
function captureIconName(name) {
    if (CAPTURE_ICON_FILENAMES[name]) {
        return CAPTURE_ICON_FILENAMES[name];
    }
    return "capture" + name.replace(/[^A-Za-z0-9]+/g, "").toLowerCase() + ".png";
}

/**
 * Lowercased set of every known capture and ability name (from
 * CAPTURE_ICON_FILENAMES/ABILITY_ICON_FILENAMES). Used by
 * filterSpoilerContent to detect when a *typed* search query is a
 * capture/ability name on its own - not just when it's clicked from the
 * autofill panel - so e.g. typing "Vault" only shows the moon that
 * actually grants the Vault capture, not every check whose title merely
 * contains the word "Vault" ("Sphynx's Treasure Vault", "Vaulting Up a
 * High-Rise", etc.).
 */
var KNOWN_CAPTURE_ABILITY_NAMES_LOWER = (function() {
    var set = {};
    Object.keys(CAPTURE_ICON_FILENAMES).forEach(function(n) { set[n.toLowerCase()] = true; });
    Object.keys(ABILITY_ICON_FILENAMES).forEach(function(n) { set[n.toLowerCase()] = true; });
    return set;
})();

/**
 * Icon key to use for a "Moon Placements by Location" group header, i.e.
 * the kingdom the checks are physically located in. Plain kingdom name;
 * always "darkside" for Dark Side/Darker Side.
 */
function moonPlacementGroupIconKey(kingdomTitle) {
    return kingdomIconKey(kingdomTitle);
}

/**
 * Icon key to use in front of every "Moon Placements by Location" row -
 * i.e. the kingdom the check is physically located in (same kingdom as
 * the group header). Plain kingdom icon for almost every check. The only
 * exceptions: "Found with <Kingdom> Art" checks, which use the
 * KINGDOM_ART_ICON_SWAP-corrected icon for the depicted kingdom (since
 * that art piece is physically found inside a different kingdom's set),
 * and Dark Side locations, which use the specific numbered "Art N" area
 * lookup when the check text names one, since each of Dark Side's areas
 * reuses a different kingdom's visuals.
 */
function moonPlacementFrontIconKey(locationKingdom, checkText) {
    if (locationKingdom === "Dark Side" || locationKingdom === "Darker Side") {
        var areaKey = darkSideArtAreaIconKey(checkText);
        if (areaKey) {
            return areaKey;
        }
        return "dark";
    }
    var depictedKey = artPieceDepictedIconKey(checkText);
    if (depictedKey) {
        return KINGDOM_ART_ICON_SWAP[depictedKey] || depictedKey;
    }
    return kingdomIconKey(locationKingdom);
}

/**
 * Icon key to use for a "Moon Placements by Location" row - i.e. the
 * moon's true home kingdom shown as "-> Kingdom". Dark Side moons use
 * their ability's icon, Mushroom Kingdom moons use their capture's icon,
 * and everything else uses that kingdom's own plain icon (this is the
 * kingdom named right there in the "-> Kingdom" text, so it should never
 * be swapped for a different kingdom's icon).
 *
 * Ability/capture icons come back as full filenames (already including
 * ".png"); plain kingdom icons come back as bare short keys (extension
 * added later in moonPlacementIconSrc).
 */
/**
 * Toggle flags for the "Moon Placements by Location" destination icon.
 * Set to 1 to force the generic kingdom icon instead of the
 * specific capture/ability icon; set to 0 to use the specific icon
 * (default).
 */
var USE_GENERIC_MUSHROOM_ICON = 0;
var USE_GENERIC_DARK_ICON = 0;

/**
 * Icon key(s) to use for a "Moon Placements by Location" row's
 * destination side. Returns an array, always in the same order the
 * captures/abilities are listed in the source text - Multi Moons that
 * grant several at once (e.g. "Mushroom Kingdom (Binoculars, Chargin'
 * Chuck, Puzzle Part (Metro Kingdom))") show one icon per item instead
 * of just the first.
 */
/**
 * Returns the raw capture/ability names listed in a moon's trailing
 * "(...)" detail text, with any "[Dupe]"/"[duplicate]" tag stripped off
 * each one - e.g. " (Long Jump [duplicate])" -> ["Long Jump"]. This is
 * the shared source of truth for both icon lookup (moonPlacementRowIconKey)
 * and search tagging (buildSpoilerModel), so a tagged item's icon and
 * its exact-match search behavior both key off the same clean name.
 * Only meaningful for Dark Side/Darker Side (abilities) and Mushroom
 * Kingdom (captures) rows; returns [] for everything else.
 */
function moonPlacementRowItemNames(trueKingdom, extraDetail) {
    if (trueKingdom === "Dark Side" || trueKingdom === "Darker Side" || trueKingdom === "Mushroom Kingdom") {
        return splitTopLevelCommas(extractOuterParenContent(extraDetail)).map(stripBracketTag);
    }
    return [];
}

function moonPlacementRowIconKey(trueKingdom, extraDetail, checkText) {
    if (trueKingdom === "Dark Side" || trueKingdom === "Darker Side") {
        if (!USE_GENERIC_DARK_ICON) {
            var abilities = moonPlacementRowItemNames(trueKingdom, extraDetail);
            if (abilities.length > 0) {
                return abilities.map(abilityIconName);
            }
            var areaKey = darkSideArtAreaIconKey(checkText) || darkSideArtAreaIconKey(extraDetail);
            if (areaKey) {
                return [areaKey];
            }
        }
        return ["dark"];
    }
    if (trueKingdom === "Mushroom Kingdom") {
        if (!USE_GENERIC_MUSHROOM_ICON) {
            var captures = moonPlacementRowItemNames(trueKingdom, extraDetail);
            if (captures.length > 0) {
                return captures.map(captureIconName);
            }
        }
        return ["mushroom"];
    }
    return [kingdomIconKey(trueKingdom)];
}

/**
 * Builds the final <img> src for an icon key. Ability/capture icon keys
 * already include their exact filename + extension (e.g.
 * "AbilitySideFlip.png"); plain kingdom short keys (e.g. "cap") get
 * ".png" appended - adjust here if the real kingdom icon files use a
 * different extension.
 */
function moonPlacementIconSrc(iconKey) {
    if (!iconKey) {
        return "";
    }
    if (/\.(png|webp|jpg|jpeg|gif|svg)$/i.test(iconKey)) {
        return SPOILER_ICON_BASE + iconKey;
    }
    return SPOILER_ICON_BASE + iconKey + ".png";
}

/**
 * Canonical, fixed display order for every check/moon name, matching
 * the vanilla in-game kingdom order. Used to sort entries within each
 * kingdom group in "Moon Placements by Location" instead of leaving
 * them in whatever order the spoiler log lists them.
 */
var MOON_FIXED_ORDER = [
    "Frog-Jumping Above the Fog",
    "Frog-Jumping from the Top Deck",
    "Cap Kingdom Timer Challenge 1",
    "Good Evening, Captain Toad!",
    "Shopping in Bonneton",
    "Skimming the Poison Tide",
    "Slipping Through the Poison Tide",
    "Push-Block Peril",
    "Hidden Among the Push-Blocks",
    "Searching the Frog Pond",
    "Secrets of the Frog Pond",
    "The Forgotten Treasure",
    "Taxi Flying Through Bonneton",
    "Bonneter Blockade",
    "Cap Kingdom Regular Cup",
    "Peach in the Cap Kingdom",
    "Found with Cap Kingdom Art",
    "Next to Glasses Bridge",
    "Danger Sign",
    "Under the Big One's Brim",
    "Fly to the Edge of the Fog",
    "Spin the Hat, Get a Prize",
    "Hidden in a Sunken Hat",
    "Fog-Shrouded Platform",
    "Bird Traveling in the Fog",
    "Caught Hopping Near the Ship!",
    "Taking Notes: In the Fog",
    "Cap Kingdom Timer Challenge 2",
    "Cap Kingdom Master Cup",
    "Roll On and On",
    "Precision Rolling",
    "Our First Power Moon",
    "Multi Moon Atop the Falls",
    "Chomp Through the Rocks",
    "Behind the Waterfall",
    "On Top of the Rubble",
    "Treasure of the Waterfall Basin",
    "Above a High Cliff",
    "Across the Floating Isles",
    "Cascade Kingdom Timer Challenge 1",
    "Cascade Kingdom Timer Challenge 2",
    "Good Morning, Captain Toad!",
    "Dinosaur Nest: Big Cleanup!",
    "Dinosaur Nest: Running Wild!",
    "Nice Shot with the Chain Chomp!",
    "Very Nice Shot with the Chain Chomp!",
    "Past the Chasm Lifts",
    "Hidden Chasm Passage",
    "Secret Path to Fossil Falls!",
    "A Tourist in the Cascade Kingdom",
    "Rolling Rock by the Falls",
    "Peach in the Cascade Kingdom",
    "Cascade Kingdom Regular Cup",
    "Caveman Cave-Fan",
    "Shopping in Fossil Falls",
    "Sphynx Traveling to the Waterfall",
    "Bottom of the Waterfall Basin",
    "Just a Hat, Skip, and a Jump",
    "Treasure Under the Cliff",
    "Next to the Stone Arch",
    "Guarded by a Colossal Fossil",
    "Under the Old Electrical Pole",
    "Under the Ground",
    "Inside the Busted Fossil",
    "Caught Hopping at the Waterfall!",
    "Taking Notes: Hurry Upward",
    "Cascade Kingdom Master Cup",
    "Across the Mysterious Clouds",
    "Atop a Wall Among the Clouds",
    "Across the Gusty Bridges",
    "Flying Far Away from Gusty Bridges",
    "Atop the Highest Tower",
    "Moon Shards in the Sand",
    "Showdown on the Inverted Pyramid",
    "The Hole in the Desert",
    "Overlooking the Desert Town",
    "Alcove in the Ruins",
    "On the Leaning Pillar",
    "Hidden Room in the Flowing Sands",
    "Secret of the Mural",
    "Secret of the Inverted Mural",
    "On Top of the Stone Archway",
    "From a Crate in the Ruins",
    "On the Lone Pillar",
    "On the Statue's Tail",
    "Hang Your Hat on the Fountain",
    "Where the Birds Gather",
    "Top of a Dune",
    "Lost in the Luggage",
    "Bullet Bill Breakthrough",
    "Inside a Block Is a Hard Place",
    "Bird Traveling the Desert",
    "Bird Traveling the Wastes",
    "The Lurker Under the Stone",
    "The Treasure of Jaxi Ruins",
    "Desert Gardening: Plaza Seed",
    "Desert Gardening: Ruins Seed",
    "Desert Gardening: Seed on the Cliff",
    "Sand Kingdom Timer Challenge 1",
    "Sand Kingdom Timer Challenge 2",
    "Sand Kingdom Timer Challenge 3",
    "Found in the Sand! Good Dog!",
    "Taking Notes: Jump on the Palm",
    "Herding Sheep in the Dunes",
    "Fishing in the Oasis",
    "Love in the Heart of the Desert",
    "Among the Five Cactuses",
    "You're Quite a Catch, Captain Toad!",
    "Jaxi Reunion!",
    "Welcome Back, Jaxi!",
    "Wandering Cactus",
    "Sand Quiz: Wonderful!",
    "Shopping in Tostarena",
    "Employees Only",
    "Sand Kingdom Slots",
    "Walking the Desert!",
    "Upper Interior: Hidden Room in the Inverted Pyramid",
    "Underground Treasure Chest",
    "Goomba Tower Assembly",
    "Under the Mummy's Curse",
    "Ice Cave Treasure",
    "Sphynx's Treasure Vault",
    "A Rumble from the Sandy Floor",
    "Dancing with New Friends",
    "The Invisible Maze",
    "Skull Sign in the Transparent Maze",
    "The Bullet Bill Maze: Break Through!",
    "The Bullet Bill Maze: Side Path",
    "Jaxi Driver",
    "Jaxi Stunt Driving",
    "Strange Neighborhood",
    "Above a Strange Neighborhood",
    "Secret Path to Tostarena!",
    "Found with Sand Kingdom Art",
    "Jammin' in the Sand Kingdom",
    "Hat-and-Seek: In the Sand",
    "Sand Kingdom Regular Cup",
    "Binding Band Returned",
    "'Round-the-World Tourist",
    "Peach in the Sand Kingdom",
    "Mighty Leap from the Palm Tree!",
    "On the North Pillar",
    "Into the Flowing Sands",
    "In the Skies Above the Canyon",
    "Island in the Poison Swamp",
    "An Invisible Gleam",
    "On the Eastern Pillar",
    "Caught Hopping in the Desert!",
    "Poster Cleanup",
    "Taking Notes: Running Down",
    "Taking Notes: In the Wall Painting",
    "Love at the Edge of the Desert",
    "More Walking in the Desert!",
    "Sand Kingdom Master Cup",
    "Where the Transparent Platforms End",
    "Jump Onto the Transparent Lift",
    "Colossal Ruins: Dash! Jump!",
    "Sinking Colossal Ruins: Hurry!",
    "Through the Freezing Waterway",
    "Freezing Waterway: Hidden Room",
    "Road to Sky Garden",
    "Flower Thieves of Sky Garden",
    "Path to the Secret Flower Field",
    "Defend the Secret Flower Field!",
    "Behind the Rock Wall",
    "Back Way Up the Mountain",
    "Rolling Rock in the Woods",
    "Caught Hopping in the Forest!",
    "Thanks for the Charge!",
    "Atop the Tall Tree",
    "Tucked Away Inside the Tunnel",
    "Over the Cliff's Edge",
    "The Nut 'Round the Corner",
    "Climb the Cliff to Get the Nut",
    "The Nut in the Red Maze",
    "The Nut at the Dead End",
    "Cracked Nut on a Crumbling Tower",
    "The Nut that Grew on the Tall Fence",
    "Fire in the Cave",
    "Hey Out There, Captain Toad!",
    "Love in the Forest Ruins",
    "Inside a Rock in the Forest",
    "Shopping in Steam Gardens",
    "Nut Planted in the Tower",
    "Stretching Your Legs",
    "Spinning-Platforms Treasure",
    "Make the Secret Flower Field Bloom",
    "Rolling Rock in the Deep Woods",
    "Glowing in the Deep Woods",
    "Past the Peculiar Pipes",
    "By the Babbling Brook in Deep Woods",
    "The Hard Rock in Deep Woods",
    "A Treasure Made from Coins",
    "Beneath the Roots of the Moving Tree",
    "Deep Woods Treasure Trap",
    "Exploring for Treasure",
    "Wooded Kingdom Timer Challenge 1",
    "Wooded Kingdom Timer Challenge 2",
    "Flooding Pipeway",
    "Flooding Pipeway Ceiling Secret",
    "Wandering in the Fog",
    "Nut Hidden in the Fog",
    "Flower Road Run",
    "Flower Road Reach",
    "Elevator Escalation",
    "Elevator Blind Spot",
    "Walking on Clouds",
    "Above the Clouds",
    "Secret Path to the Steam Gardens!",
    "Found with Wooded Kingdom Art",
    "Swing Around Secret Flower Field",
    "Jammin' in the Wooded Kingdom",
    "Wooded Kingdom Regular Cup",
    "Peach in the Wooded Kingdom",
    "High Up in the Cave",
    "Lost in the Tall Trees",
    "Looking Down on the Goombas",
    "High Up on a Rock Wall",
    "The Nut in the Robot Storeroom",
    "Above the Iron Mountain Path",
    "The Nut Under the Observation Deck",
    "Bird Traveling the Forest",
    "Invader in the Sky Garden",
    "Hot, Hot, Hot from the Campfire",
    "Wooded Kingdom Timer Challenge 3",
    "Moon Shards in the Forest",
    "Taking Notes: On Top of the Wall",
    "Taking Notes: Stretching",
    "Wooded Kingdom Master Cup",
    "I Met an Uproot!",
    "Invisible Road: Danger!",
    "Invisible Road: Hidden Room",
    "Herding Sheep Above the Forest Fog",
    "Herding Sheep on the Iron Bridge",
    "Down and Back Breakdown Road",
    "Below Breakdown Road",
    "Broodals Over the Lake",
    "Dorrie-Back Rider",
    "Cheep Cheep Crossing",
    "End of the Hidden Passage",
    "What's in the Box?",
    "On the Lakeshore",
    "From the Broken Pillar",
    "Treasure in the Spiky Waterway",
    "Lake Gardening: Spiky Passage Seed",
    "Lake Kingdom Timer Challenge 1",
    "Lake Kingdom Timer Challenge 2",
    "Moon Shards in the Lake",
    "Taking Notes: Dive and Swim",
    "Taking Notes: In the Cliffside",
    "Lake Fishing",
    "I Met a Lake Cheep Cheep!",
    "Our Secret Little Room",
    "Let's Go Swimming, Captain Toad!",
    "Shopping in Lake Lamode",
    "A Successful Repair Job",
    "I Feel Underdressed",
    "Unzip the Chasm",
    "Super-Secret Zipper",
    "Jump, Grab, Cling, and Climb",
    "Jump, Grab, and Climb Some More",
    "Secret Path to Lake Lamode!",
    "Found with Lake Kingdom Art",
    "Taxi Flying Through Lake Lamode",
    "That Trendy \\\"Pirate\\\" Look",
    "Space Is \\\"In\\\" Right Now",
    "That \\\"Old West\\\" Style",
    "Lake Kingdom Regular Cup",
    "Peach in the Lake Kingdom",
    "Behind the Floodgate",
    "High-Flying Leap",
    "Deep, Deep Down",
    "Rooftop of the Water Plaza",
    "Bird Traveling Over the Lake",
    "Love by the Lake",
    "Lake Kingdom Master Cup",
    "Waves of Poison: Hoppin' Over",
    "Waves of Poison: Hop to It!",
    "Picture Match: Basically a Goomba",
    "Peach in the Cloud Kingdom",
    "Digging in the...Cloud?",
    "High, High Above the Clouds",
    "Crossing the Cloud Sea",
    "Taking Notes: Up and Down",
    "Picture Match: A Stellar Goomba!",
    "King of the Cube!",
    "The Sixth Face",
    "Atop a Propeller Pillar",
    "Below the Cliff's Edge",
    "Inside the Stone Cage",
    "On a Tree in the Swamp",
    "Over the Fuzzies, Above the Swamp",
    "Avoiding Fuzzies Inside the Wall",
    "Inside the Rising Stone Pillar",
    "Enjoying the View of Forgotten Isle",
    "On the Mountain Road",
    "A Propeller Pillar's Secret",
    "Wrecked Rock Block",
    "A Butterfly's Treasure",
    "Caught Hopping in the Jungle!",
    "Cave Gardening",
    "Moon Shards in the Jungle",
    "Peeking Out from Under the Bridge",
    "Twist 'n' Turn-Up Treasure",
    "Soaring Over Forgotten Isle!",
    "The Caged Gold",
    "Get Some Rest, Captain Toad",
    "Shopping on Forgotten Isle",
    "Taxi Flying Through Forgotten Isle",
    "I Met a Tropical Wiggler!",
    "Lost Kingdom Regular Cup",
    "Peach in the Lost Kingdom",
    "The Shining Fruit",
    "Jump Down to the Top of a Tree",
    "Line It Up, Blow It Up",
    "Taking Notes: Stretch and Shrink",
    "Lost Kingdom Master Cup",
    "Lost Kingdom Timer Challenge",
    "Stretch and Traverse the Jungle",
    "Aglow in the Jungle",
    "Chasing Klepto",
    "Extremely Hot Bath",
    "New Donk City's Pest Problem",
    "Drummer on Board!",
    "Guitarist on Board!",
    "Bassist on Board!",
    "Trumpeter on Board!",
    "Powering Up the Station",
    "A Traditional Festival!",
    "Inside an Iron Girder",
    "Swaying in the Breeze",
    "Girder Sandwich",
    "Glittering Above the Pool",
    "Dizzying Heights",
    "Secret Girder Tunnel!",
    "Who Piled Garbage on This?",
    "Hidden in the Scrap",
    "Left at the Café?",
    "Caught Hopping on a Building!",
    "How Do They Take Out the Trash?",
    "Metro Kingdom Timer Challenge 1",
    "Metro Kingdom Timer Challenge 2",
    "City Gardening: Building Planter",
    "City Gardening: Plaza Planter",
    "City Gardening: Rooftop Planter",
    "How You Doin', Captain Toad?",
    "Free Parking: Rooftop Hop",
    "Bench Friends",
    "Shopping in New Donk City",
    "Metro Kingdom Slots",
    "Jump-Rope Hero",
    "Jump-Rope Genius",
    "Remotely Captured Car",
    "RC Car Pro!",
    "Taking Notes: In the Private Room",
    "City Hall Lost & Found",
    "Sewer Treasure",
    "Celebrating in the Streets!",
    "Pushing Through the Crowd",
    "High Over the Crowd",
    "Rewiring the Neighborhood",
    "Off the Beaten Wire",
    "Moon Shards Under Siege",
    "Sharpshooting Under Siege",
    "Inside the Rotating Maze",
    "Outside the Rotating Maze",
    "Hanging from a High-Rise",
    "Vaulting Up a High-Rise",
    "Bullet Billding",
    "One Man's Trash...",
    "Motor Scooter: Escape!",
    "Big Jump: Escape!",
    "Secret Path to New Donk City!",
    "A Tourist in the Metro Kingdom!",
    "Found with Metro Kingdom Art",
    "Bird Traveling in the City",
    "Mario Signs His Name",
    "Surprise Clown!",
    "A Request from the Mayor",
    "Jammin' in the Metro Kingdom",
    "Sphynx in the City",
    "Free Parking: Leap of Faith",
    "Metro Kingdom Regular Cup",
    "Hat-and-Seek: In the City",
    "Powering Up the Power Plant",
    "Up on the Big Screen",
    "Down Inside the Big Screen",
    "Peach in the Metro Kingdom",
    "Hanging Between Buildings",
    "Crossing Lines",
    "Out of a Crate in the City",
    "Bird Traveling in the Park",
    "Metro Kingdom Timer Challenge 3",
    "Found in the Park! Good Dog!",
    "RC Car Champ!",
    "Metro Kingdom Master Cup",
    "Hat-and-Seek: In the Crowd",
    "Scaling Pitchblack Mountain",
    "Reaching Pitchblack Island",
    "Swinging Scaffolding: Jump!",
    "Swinging Scaffolding: Break!",
    "Motor Scooter Daredevil!",
    "Full-Throttle Scooting!",
    "The Stone Pillar Seal",
    "The Lighthouse Seal",
    "The Hot Spring Seal",
    "The Seal Above the Canyon",
    "The Glass Is Half Full!",
    "On the Cliff Overlooking the Beach",
    "Ride the Jetstream",
    "Ocean-Bottom Maze: Treasure",
    "Ocean-Bottom Maze: Hidden Room",
    "Underwater Highway Tunnel",
    "Shh! It's a Shortcut!",
    "Gap in the Ocean Trench",
    "Slip Through the Nesting Spot",
    "Merci, Dorrie!",
    "Bonjour, Dorrie!",
    "Under a Dangerous Ceiling",
    "What the Waves Left Behind",
    "The Back Canyon: Excavate!",
    "Bubblaine Northern Reaches",
    "Wriggling on the Sandy Bottom",
    "Glass Palace Treasure Chest",
    "Treasure Trap Hidden in the Inlet",
    "Sea Gardening: Inlet Seed",
    "Sea Gardening: Canyon Seed",
    "Sea Gardening: Hot-Spring Seed",
    "Sea Gardening: Ocean Trench Seed",
    "Seaside Kingdom Timer Challenge 1",
    "Seaside Kingdom Timer Challenge 2",
    "Found on the Beach! Good Dog!",
    "Moon Shards in the Sea",
    "Taking Notes: Ocean Surface Dash",
    "Love by the Seaside",
    "Lighthouse Leaper",
    "Good Job, Captain Toad!",
    "Ocean Quiz: Good!",
    "Shopping in Bubblaine",
    "Beach Volleyball: Champ",
    "Beach Volleyball: Hero of the Beach!",
    "Looking Back in the Dark Waterway",
    "The Sphynx's Underwater Vault",
    "A Rumble on the Seaside Floor",
    "A Relaxing Dance",
    "Wading in the Cloud Sea",
    "Sunken Treasure in the Cloud Sea",
    "Fly Through the Narrow Valley",
    "Treasure Chest in the Narrow Valley",
    "Hurry and Stretch",
    "Stretch on the Side Path",
    "Secret Path to Bubblaine!",
    "Found with Seaside Kingdom Art",
    "Seaside Kingdom Regular Cup",
    "Peach in the Seaside Kingdom",
    "Above the Parasol: Catch!",
    "What Shines Inside the Glass",
    "A Fine Detail on the Glass",
    "Underwater Highway West: Explore!",
    "Underwater Highway East: Explore!",
    "Rapid Ascent on Hot Spring Island",
    "A Light Next to the Lighthouse",
    "The Tall Rock Shelf in the Deep Ocean",
    "At the Base of the Lighthouse",
    "Bird Traveling Over the Ocean",
    "Caught Hopping at Glass Palace!",
    "Seaside Kingdom Timer Challenge 3",
    "Taking Notes: Ocean-Bottom Maze",
    "Taking Notes in the Sea",
    "Seaside Kingdom Master Cup",
    "Aim! Poke!",
    "Poke! Roll!",
    "The Spinning Maze: Search!",
    "The Spinning Maze: Open!",
    "The Icicle Barrier",
    "The Ice Wall Barrier",
    "The Gusty Barrier",
    "The Snowy Mountain Barrier",
    "The Bound Bowl Grand Prix",
    "Entrance to Shiveria",
    "Behind Snowy Mountain",
    "Shining in the Snow in Town",
    "Atop a Blustery Arch",
    "Caught Hopping in the Snow!",
    "The Shiverian Treasure Chest",
    "Treasure in the Ice Wall",
    "Snow Kingdom Timer Challenge 1",
    "Snow Kingdom Timer Challenge 2",
    "Moon Shards in the Snow",
    "Taking Notes: Snow Path Dash",
    "Fishing in the Glacier!",
    "Ice-Dodging Goomba Stack",
    "Captain Toad is Chilly!",
    "I'm Not Cold!",
    "Shopping in Shiveria",
    "Walking on Ice!",
    "Snowline Circuit Class S",
    "Dashing Over Cold Water!",
    "Dashing Above and Beyond!",
    "Jump 'n' Swim in the Freezing Water",
    "Freezing Water Near the Ceiling",
    "Blowing and Sliding",
    "Moon Shards in the Cold Room",
    "Slip Behind the Ice",
    "Spinning Above the Clouds",
    "High-Altitude Spinning",
    "Secret Path to Shiveria!",
    "Found with Snow Kingdom Art",
    "Snow Kingdom Regular Cup",
    "Hat-and-Seek in the Snow",
    "Peach in the Snow Kingdom",
    "Shining on High",
    "Above the Freezing Fishing Pond",
    "Ice Floe Swimming",
    "Icy Jump Challenge",
    "Forgotten in the Holding Room",
    "It Popped Out of the Ice",
    "Deep in the Cold, Cold Water",
    "Water Pooling in the Crevasse",
    "Squirming Under Ice",
    "Snow Kingdom Timer Challenge 3",
    "Stacked-Up Ice Climb",
    "I Met a Snow Cheep Cheep!",
    "Even More Walking on Ice!",
    "Snow Kingdom Master Cup",
    "Iceburn Circuit Class A",
    "Iceburn Circuit Class S",
    "Running the Flower Road",
    "Looking Back on the Flower Road",
    "The Broodals Are After Some Cookin'",
    "Under the Cheese Rocks",
    "Big Pot on the Volcano: Dive In!",
    "Climb Up the Cascading Magma",
    "Cookatiel Showdown!",
    "Piled on the Salt",
    "Lurking in the Pillar's Shadow",
    "Atop the Jutting Crag",
    "Is This an Ingredient Too?!",
    "Atop a Column in a Row",
    "Surrounded by Tall Mountains",
    "Island of Salt Floating in the Lava",
    "Overlooking a Bunch of Ingredients",
    "Light the Lantern on the Small Island",
    "Golden Turnip Recipe 1",
    "Golden Turnip Recipe 2",
    "Golden Turnip Recipe 3",
    "Luncheon Kingdom Timer Challenge 1",
    "Luncheon Kingdom Timer Challenge 2",
    "Luncheon Kingdom Timer Challenge 3",
    "Beneath the Rolling Vegetables",
    "All the Cracks Are Fixed",
    "Taking Notes: Swimming in Magma",
    "Love Above the Lava",
    "Shopping in Mount Volbono",
    "Luncheon Kingdom Slots",
    "A Strong Simmer",
    "An Extreme Simmer",
    "Alcove Behind the Pillars of Magma",
    "Treasure Beneath the Cheese Rocks",
    "Light the Two Flames",
    "Light the Far-Off Lanterns",
    "Bon Appétit, Captain Toad!",
    "The Treasure Chest in the Veggies",
    "Caught Hopping at the Volcano!",
    "Taking Notes: Big Pot Swim",
    "Magma Swamp: Floating and Sinking",
    "Corner of the Magma Swamp",
    "Magma Narrow Path",
    "Crossing to the Magma",
    "Fork Flickin' to the Summit",
    "Fork Flickin' Detour",
    "Excavate 'n' Search the Cheese Rocks",
    "Climb the Cheese Rocks",
    "Spinning Athletics End Goal",
    "Taking Notes: Spinning Athletics",
    "Secret Path to Mount Volbono!",
    "A Tourist in the Luncheon Kingdom!",
    "Found with Luncheon Kingdom Art",
    "The Rooftop Lantern",
    "Jammin' in the Luncheon Kingdom",
    "Mechanic: Repairs Complete!",
    "Diving from the Big Pot!",
    "Hat-and-Seek: Among the Food",
    "Luncheon Kingdom: Regular Cup",
    "Peach in the Luncheon Kingdom",
    "From Inside a Bright Stone",
    "Under the Meat Plateau",
    "On Top of a Tall, Tall Roof",
    "From a Crack in the Hard Ground",
    "By the Cannon Pointed at the Big Pot",
    "Luncheon Kingdom: Master Cup",
    "Stepping Over the Gears",
    "Lanterns on the Gear Steps",
    "Volcano Cave Cruisin'",
    "Volcano Cave and Mysterious Clouds",
    "Treasure of the Lava Islands",
    "Flying Over the Lava Islands",
    "Battle with the Lord of Lightning!",
    "In the Ancient Treasure Chest",
    "Roulette Tower: Climbed",
    "Roulette Tower: Stopped",
    "Peach in the Ruined Kingdom",
    "Caught on a Big Horn",
    "Upon the Broken Arch",
    "Rolling Rock on the Battlefield",
    "Charging Through an Army",
    "The Mummy Army's Curse",
    "Infiltrate Bowser's Castle!",
    "Smart Bombing",
    "Big Broodal Battle",
    "Showdown at Bowser's Castle",
    "Behind the Big Wall",
    "Treasure Inside the Turret",
    "From the Side Above the Castle Gate",
    "Sunken Treasure in the Moat",
    "Past the Moving Wall",
    "Above the Poison Swamp",
    "Knocking Down the Nice Frame",
    "Caught on the Iron Fence",
    "On the Giant Bowser Statue's Nose",
    "Inside a Block in the Castle",
    "Caught Hopping at Bowser's Castle!",
    "Exterminate the Ogres!",
    "Bowser's Kingdom Timer Challenge 1",
    "Taking Notes: Between Spinies",
    "Stack Up Above the Wall",
    "Hidden Corridor Under the Floor",
    "Poking Your Nose in the Plaster Wall",
    "Poking the Turret Wall",
    "Poking Your Nose by the Great Gate",
    "Jizo All in a Row",
    "Underground Jizo",
    "Found Behind Bars!",
    "Fishing(?) in Bowser's Castle",
    "Good to See You, Captain Toad!",
    "Shopping at Bowser's Castle",
    "Bowser's Castle Treasure Vault",
    "Scene of Crossing the Poison Swamp",
    "Taking Notes: In the Folding Screen",
    "On Top of the Spinning Tower",
    "Down and Up the Spinning Tower",
    "Jizo's Big Adventure",
    "Jizo and the Hidden Room",
    "Dashing Above the Clouds",
    "Dashing Through the Clouds",
    "Sphynx Over Bowser's Castle",
    "I Met a Pokio!",
    "Bowser's Kingdom Regular Cup",
    "A Rumble Under the Arena Floor",
    "Secret Path to Bowser's Castle!",
    "Peach in Bowser's Kingdom",
    "Found with Bowser's Kingdom Art",
    "Behind the Tall Wall: Poke, Poke!",
    "From Crates in the Moat",
    "Caught on the Giant Horn",
    "Inside a Block at the Gate",
    "Small Bird in Bowser's Castle",
    "Invader in Bowser's Castle",
    "Jumping from Flag to Flag",
    "Bowser's Kingdom Timer Challenge 2",
    "Taking Notes: On the Wall",
    "Taking Notes with a Spinning Throw",
    "Third Courtyard Outskirts",
    "Stone Wall Circuit",
    "Bowser's Kingdom Master Cup",
    "Searching Hexagon Tower",
    "Center of Hexagon Tower",
    "Climb the Wooden Tower",
    "Poke the Wooden Tower",
    "Shining Above the Moon",
    "Along the Cliff Face",
    "The Tip of a White Spire",
    "Rolling Rock on the Moon",
    "Caught Hopping on the Moon!",
    "Cliffside Treasure Chest",
    "Moon Kingdom Timer Challenge 1",
    "Taking Notes: On the Moon's Surface",
    "Under the Bowser Statue",
    "In a Hole in the Magma",
    "Around the Barrier Wall",
    "On Top of the Cannon",
    "Fly to the Treasure Chest and Back",
    "Up in the Rafters",
    "Sneaking Around in the Crater",
    "Found on the Moon, Good Dog!",
    "Moon Shards on the Moon",
    "Moon Quiz: Amazing!",
    "Thanks, Captain Toad!",
    "Shopping in Honeylune Ridge",
    "Walking on the Moon!",
    "Moon Kingdom Regular Cup",
    "Doctor in the House",
    "Sphynx's Hidden Vault",
    "A Tourist in the Moon Kingdom!",
    "Peach in the Moon Kingdom",
    "Found with Moon Kingdom Art",
    "Mysterious Flying Object",
    "Hidden on the Side of the Cliff",
    "Jumping High as a Frog",
    "Moon Kingdom Timer Challenge 2",
    "Walking on the Moon: Again!",
    "Moon Kingdom Master Cup",
    "Taking Notes: In Low Gravity",
    "Center of the Galaxy",
    "Edge of the Galaxy",
    "Navigating Giant Swings",
    "A Swing on Top of a Swing",
    "Perched on the Castle Roof",
    "Pops Out of the Tail",
    "Caught Hopping at Peach's Castle!",
    "Gardening for Toad: Garden Seed",
    "Gardening for Toad: Field Seed",
    "Gardening for Toad: Pasture Seed",
    "Gardening for Toad: Lake Seed",
    "Grow a Flower Garden",
    "Mushroom Kingdom Timer Challenge",
    "Found at Peach's Castle! Good Dog!",
    "Taking Notes: Around the Well",
    "Herding Sheep at Peach's Castle",
    "Gobbling Fruit with Yoshi",
    "Yoshi's Second Helping!",
    "Yoshi's All Filled Up!",
    "Love at Peach's Castle",
    "Toad Defender",
    "Forever Onward, Captain Toad!",
    "Jammin' in the Mushroom Kingdom",
    "Shopping Near Peach's Castle",
    "Mushroom Kingdom Regular Cup",
    "Mushroom Kingdom Master Cup",
    "Picture Match: Basically Mario",
    "Picture Match: A Stellar Mario!",
    "Light from the Ceiling",
    "Loose-Tile Trackdown",
    "Totally Classic!",
    "Courtyard Chest Trap",
    "Yoshi's Feast in the Sea of Clouds",
    "Sunken Star in the Sea of Clouds",
    "Secret 2D Treasure",
    "2D Boost from Bullet Bill",
    "Tussle in Tostarena: Rematch",
    "Struggle in Steam Gardens: Rematch",
    "Dust-Up in New Donk City: Rematch",
    "Battle in Bubblaine: Rematch",
    "Blowup at Mount Volbono: Rematch",
    "Rumble in Crumbleden: Rematch",
    "Secret Path to Peach's Castle!",
    "A Tourist in the Mushroom Kingdom!",
    "Found with Mushroom Kingdom Art",
    "Hat-and-Seek: Mushroom Kingdom",
    "Princess Peach, Home Again!",
    "Arrival at Rabbit Ridge!",
    "Captain Toad on the Dark Side!",
    "Breakdown Road: Hurry!",
    "Breakdown Road: Final Challenge!",
    "Invisible Road: Rush!",
    "Invisible Road: Secret!",
    "Vanishing Road Rush",
    "Vanishing Road Challenge",
    "Yoshi Under Siege",
    "Fruit Feast Under Siege",
    "Yoshi on the Sinking Island",
    "Fruit Feast on the Sinking Island",
    "Yoshi's Magma Swamp",
    "Fruit Feast in the Magma Swamp",
    "Found with Dark Side Art 1",
    "Found with Dark Side Art 2",
    "Found with Dark Side Art 3",
    "Found with Dark Side Art 4",
    "Found with Dark Side Art 5",
    "Found with Dark Side Art 6",
    "Found with Dark Side Art 7",
    "Found with Dark Side Art 8",
    "Found with Dark Side Art 9",
    "Found with Dark Side Art 10",
    "Long Journey's End",
];

var MOON_ORDER_INDEX = {};
(function buildMoonOrderIndex() {
    for (var i = 0; i < MOON_FIXED_ORDER.length; i++) {
        MOON_ORDER_INDEX[MOON_FIXED_ORDER[i]] = i;
    }
})();

/**
 * Sorts "entry" rows into MOON_FIXED_ORDER within each contiguous run
 * between group/item rows. Rows whose check name isn't in the fixed
 * order list (or entries outside the known-kingdom format, which have
 * no checkName) are left in their original relative position, pushed
 * after any recognized entries in that same run.
 */
function sortEntriesByFixedOrder(rows) {
    var segStart = -1;
    for (var i = 0; i <= rows.length; i++) {
        var isSortable = i < rows.length && rows[i].type === "entry" && rows[i].checkName;
        if (isSortable) {
            if (segStart === -1) {
                segStart = i;
            }
        } else if (segStart !== -1) {
            var seg = rows.slice(segStart, i);
            seg.sort(function (a, b) {
                var ia = MOON_ORDER_INDEX.hasOwnProperty(a.checkName) ? MOON_ORDER_INDEX[a.checkName] : Infinity;
                var ib = MOON_ORDER_INDEX.hasOwnProperty(b.checkName) ? MOON_ORDER_INDEX[b.checkName] : Infinity;
                return ia - ib;
            });
            for (var j = 0; j < seg.length; j++) {
                rows[segStart + j] = seg[j];
            }
            segStart = -1;
        }
    }
    return rows;
}

/**
 * Within each contiguous run of Painting Links entry rows, moves the row
 * tagged "[Free - unlocked from the start]" to the front of that run so it
 * always appears first, leaving every other row in its original relative
 * order.
 */
function sortPaintingsFreeFirst(rows) {
    var segStart = -1;
    for (var i = 0; i <= rows.length; i++) {
        var isPaintingRow = i < rows.length && rows[i].type === "entry" && rows[i].isPainting;
        if (isPaintingRow) {
            if (segStart === -1) {
                segStart = i;
            }
        } else if (segStart !== -1) {
            var seg = rows.slice(segStart, i);
            var freeIdx = -1;
            for (var k = 0; k < seg.length; k++) {
                if (/\[Free/i.test(seg[k].value || "")) {
                    freeIdx = k;
                    break;
                }
            }
            if (freeIdx > 0) {
                var freeRow = seg.splice(freeIdx, 1)[0];
                seg.unshift(freeRow);
            }
            for (var j = 0; j < seg.length; j++) {
                rows[segStart + j] = seg[j];
            }
            segStart = -1;
        }
    }
    return rows;
}

function buildSpoilerModel(lines, sectionTitle) {
    var rows = [];
    var entryCount = 0;
    var nonBlankCount = 0;
    var bulletPattern = /^[-*•]\s+/;
    var numberedPattern = /^\d+\.\s+/;
    var sphereMarker = /^@@SPHERE@@(.+)$/;
    var choiceGroupMarker = /^@@CHOICEGROUP@@(.+)$/;
    var currentGroupTitle = "";

    for (var i = 0; i < lines.length; i++) {
        var raw = lines[i];
        var trimmed = raw.trim();
        if (trimmed === "") {
            continue;
        }
        nonBlankCount++;

        var choiceGroupMatch = trimmed.match(choiceGroupMarker);
        if (choiceGroupMatch) {
            rows.push({ type: "group", text: choiceGroupMatch[1], major: false, isChoice: true });
            continue;
        }

        var sphereMatch = trimmed.match(sphereMarker);
        if (sphereMatch) {
            rows.push({ type: "group", text: sphereMatch[1], major: true });
            currentGroupTitle = normalizeGroupTitle(sphereMatch[1]);
            continue;
        }

        var isIndented = /^\s/.test(raw);

        if (numberedPattern.test(trimmed)) {
            rows.push({ type: "item", text: labelCheckKingdom(trimmed) });
            continue;
        }

        var hasBullet = bulletPattern.test(trimmed);
        var unbulleted = hasBullet ? trimmed.replace(bulletPattern, "") : trimmed;

        var entry = splitSpoilerEntry(unbulleted, isIndented);
        if (entry) {
            if (KNOWN_KINGDOM_NAMES.indexOf(currentGroupTitle) !== -1 && entry.check && entry.source) {
                var trueKingdom = MOON_HOME_KINGDOM[entry.moon] || extractKingdomOnly(entry.source);
                var extraDetail = extractExtraDetail(entry.source);
                var multiTag = MOON_IS_MULTI[entry.moon] ? "  ✦ Multi Moon" : "";
                var rockKeyTag = /Moon Rock Key$/.test(entry.moon) ? "  (" + entry.moon + ")" : "";
                var itemNames = moonPlacementRowItemNames(trueKingdom, extraDetail);
                // "(Health Upgrade)" is shown as an icon instead of text.
                var isHealthUpgrade = /^\s*\(Health Upgrade\)\s*$/i.test(extraDetail);
                var rowIcons = moonPlacementRowIconKey(trueKingdom, extraDetail, entry.check);
                if (isHealthUpgrade) {
                    extraDetail = "";
                    rowIcons = rowIcons.concat([ABILITY_ICON_FILENAMES["Health Upgrade"]]);
                    itemNames = itemNames.concat(["Health Upgrade"]);
                }
                rows.push({
                    type: "entry",
                    key: entry.check + multiTag,
                    value: "→  " + trueKingdom + extraDetail + rockKeyTag,
                    icons: rowIcons,
                    icon2: rockKeyTag ? "moonrockkey.png" : null,
                    frontIcon: moonPlacementFrontIconKey(currentGroupTitle, entry.check),
                    checkName: entry.check,
                    tags: itemNames.map(function(n) { return n.toLowerCase(); })
                });
            } else if (sectionTitle === "Moon Requirements" && entry.key && entry.value) {
                var reqKingdom = normalizeGroupTitle(entry.key);
                rows.push({
                    type: "entry",
                    key: entry.key,
                    value: entry.value,
                    frontIcon: KNOWN_KINGDOM_NAMES.indexOf(reqKingdom) !== -1 ? kingdomIconKey(reqKingdom) : null
                });
            } else if (sectionTitle === "Painting Links" && entry.key && entry.value) {
                var fromParsed = extractPaintingKingdomAndTag(entry.key);
                var toParsed = extractPaintingKingdomAndTag(entry.value);
                if (fromParsed.kingdom && toParsed.kingdom) {
                    rows.push({
                        type: "entry",
                        key: fromParsed.kingdom,
                        value: "→  " + toParsed.kingdom + toParsed.tag,
                        frontIcon: paintingIconKey(fromParsed.kingdom),
                        icon: paintingIconKey(toParsed.kingdom),
                        isPainting: true
                    });
                } else {
                    rows.push({ type: "entry", key: entry.key, value: entry.value });
                }
            } else {
                rows.push({ type: "entry", key: entry.key, value: entry.value });
            }
            entryCount++;
            continue;
        }

        if (hasBullet || isIndented) {
            rows.push({ type: "item", text: labelCheckKingdom(unbulleted) });
            continue;
        }

        var groupTitle = normalizeGroupTitle(trimmed);
        rows.push({
            type: "group",
            text: trimmed,
            major: false,
            icon: KNOWN_KINGDOM_NAMES.indexOf(groupTitle) !== -1 ? moonPlacementGroupIconKey(groupTitle) : null
        });
        currentGroupTitle = groupTitle;
    }

    return { rows: sortPaintingsFreeFirst(sortEntriesByFixedOrder(rows)), entryCount: entryCount, nonBlankCount: nonBlankCount };
}

function renderSpoilerSection(section) {
    var contentEl = document.getElementById('spoiler-content');
    var toolbar = document.getElementById('spoiler-toolbar');
    var countEl = document.getElementById('spoiler-count');
    var model = buildSpoilerModel(section.lines, section.title);
    spoilerKnownTags = {};

    var listy = model.rows.length > 0 &&
        (model.entryCount + countItemRows(model.rows)) / model.nonBlankCount >= 0.5;

    setSpoilerAutofillAvailable(section.title === "Final Moon Placements");

    if (!listy) {
        contentEl.className = "spoiler-content raw-mode";
        contentEl.textContent = section.lines.join("\n").trim();
        if (toolbar) {
            toolbar.style.display = "none";
        }
        if (countEl) {
            countEl.textContent = "";
        }
        return;
    }

    contentEl.className = "spoiler-content";
    contentEl.innerHTML = "";
    var table = document.createElement("div");
    table.className = "spoiler-table";
    var groupCounter = 0;
    var currentGroupId = "";
    var currentMajorGroupId = "";
    var totalRows = 0;

    for (var i = 0; i < model.rows.length; i++) {
        var row = model.rows[i];
        if (row.type === "group") {
            groupCounter++;
            var groupId = "spoiler-group-" + groupCounter;
            var header = document.createElement("div");
            header.className = row.major ? "spoiler-group-header major" : "spoiler-group-header";
            header.id = groupId;
            if (row.icon) {
                var groupIconImg = document.createElement("img");
                groupIconImg.className = "spoiler-icon spoiler-group-icon";
                groupIconImg.src = moonPlacementIconSrc(row.icon);
                groupIconImg.alt = "";
                header.appendChild(groupIconImg);
            }
            header.appendChild(document.createTextNode(row.text));
            table.appendChild(header);

            if (row.major) {
                currentMajorGroupId = groupId;
                currentGroupId = "";
            } else {
                currentGroupId = groupId;
            }
        } else if (row.type === "entry") {
            totalRows++;
            var entryRow = document.createElement("div");
            entryRow.className = "spoiler-row";
            entryRow.setAttribute("data-search", (row.key + " " + row.value).toLowerCase());
            entryRow.setAttribute("data-group", currentGroupId);
            entryRow.setAttribute("data-parent-group", currentMajorGroupId);
            if (row.tags && row.tags.length > 0) {
                entryRow.setAttribute("data-tags", "|" + row.tags.join("|") + "|");
                for (var ti = 0; ti < row.tags.length; ti++) {
                    spoilerKnownTags[row.tags[ti]] = true;
                }
            }
            var keyEl = document.createElement("span");
            keyEl.className = "spoiler-row-key";
            if (row.frontIcon) {
                var frontIconImg = document.createElement("img");
                frontIconImg.className = "spoiler-icon spoiler-row-front-icon" + (row.isPainting ? " spoiler-painting-icon" : "");
                frontIconImg.src = moonPlacementIconSrc(row.frontIcon);
                frontIconImg.alt = "";
                keyEl.appendChild(frontIconImg);
            }
            keyEl.appendChild(document.createTextNode(row.key));
            var valEl = document.createElement("span");
            valEl.className = "spoiler-row-value";
            if (row.icon) {
                var rowIconImg = document.createElement("img");
                rowIconImg.className = "spoiler-icon spoiler-row-icon" + (row.isPainting ? " spoiler-painting-icon" : "");
                rowIconImg.src = moonPlacementIconSrc(row.icon);
                rowIconImg.alt = "";
                valEl.appendChild(rowIconImg);
            }
            if (row.icons) {
                for (var ii = 0; ii < row.icons.length; ii++) {
                    var multiIconImg = document.createElement("img");
                    multiIconImg.className = "spoiler-icon spoiler-row-icon";
                    multiIconImg.src = moonPlacementIconSrc(row.icons[ii]);
                    multiIconImg.alt = "";
                    valEl.appendChild(multiIconImg);
                }
            }
            if (row.icon2) {
                var rowIcon2Img = document.createElement("img");
                rowIcon2Img.className = "spoiler-icon spoiler-row-icon";
                rowIcon2Img.src = moonPlacementIconSrc(row.icon2);
                rowIcon2Img.alt = "";
                valEl.appendChild(rowIcon2Img);
            }
            valEl.appendChild(document.createTextNode(row.value));
            entryRow.appendChild(keyEl);
            entryRow.appendChild(valEl);
            table.appendChild(entryRow);
        } else {
            totalRows++;
            var itemRow = document.createElement("div");
            itemRow.className = "spoiler-list-item";
            itemRow.setAttribute("data-search", row.text.toLowerCase());
            itemRow.setAttribute("data-group", currentGroupId);
            itemRow.setAttribute("data-parent-group", currentMajorGroupId);
            itemRow.textContent = row.text;
            table.appendChild(itemRow);
        }
    }

    contentEl.appendChild(table);

    if (toolbar) {
        toolbar.style.display = totalRows > 6 ? "flex" : "none";
    }
    if (countEl) {
        countEl.textContent = totalRows + (totalRows === 1 ? " entry" : " entries");
    }
}

function countItemRows(rows) {
    var count = 0;
    for (var i = 0; i < rows.length; i++) {
        if (rows[i].type === "item") {
            count++;
        }
    }
    return count;
}

function filterSpoilerContent(query, exact) {
    var contentEl = document.getElementById('spoiler-content');
    var countEl = document.getElementById('spoiler-count');
    if (!contentEl) {
        return;
    }
    var q = query.trim().toLowerCase();

    // A query that IS a known capture/ability name (typed by hand, not
    // just clicked from the autofill panel) should behave the same way
    // as clicking that item there: exact tag match only, so it can't
    // also pick up unrelated checks whose title merely contains that
    // word (e.g. "Vault" matching "Sphynx's Treasure Vault"). Checked
    // against every tag actually present in this section first (covers
    // every capture/ability in the loaded log), falling back to the
    // static icon-name tables for good measure.
    var useExact = exact || (q !== "" && (spoilerKnownTags.hasOwnProperty(q) || KNOWN_CAPTURE_ABILITY_NAMES_LOWER.hasOwnProperty(q)));

    var searchable = [];
    var rows = contentEl.getElementsByClassName('spoiler-row');
    var items = contentEl.getElementsByClassName('spoiler-list-item');
    for (var i = 0; i < rows.length; i++) { searchable.push(rows[i]); }
    for (var j = 0; j < items.length; j++) { searchable.push(items[j]); }

    var groupHasMatch = {};
    var visibleCount = 0;

    for (var k = 0; k < searchable.length; k++) {
        var el = searchable[k];
        var match;
        if (useExact) {
            // Exact tag match only (e.g. Captures/Abilities autofill): a
            // capture named "Bowser" must match only rows tagged exactly
            // "bowser", not every "Bowser's Kingdom" location row that
            // happens to contain that substring.
            var tagStr = el.getAttribute("data-tags");
            match = q === "" || (!!tagStr && tagStr.indexOf("|" + q + "|") !== -1);
        } else {
            match = q === "" || el.getAttribute("data-search").indexOf(q) !== -1;
        }
        el.style.display = match ? "" : "none";
        if (match) {
            visibleCount++;
            var gid = el.getAttribute("data-group");
            if (gid) {
                groupHasMatch[gid] = true;
            }
            var pgid = el.getAttribute("data-parent-group");
            if (pgid) {
                groupHasMatch[pgid] = true;
            }
        }
    }

    var groups = contentEl.getElementsByClassName('spoiler-group-header');
    for (var g = 0; g < groups.length; g++) {
        groups[g].style.display = groupHasMatch[groups[g].id] ? "" : "none";
    }

    var existingEmpty = document.getElementById('spoiler-no-results');
    if (visibleCount === 0 && searchable.length > 0) {
        if (!existingEmpty) {
            var empty = document.createElement("div");
            empty.className = "spoiler-no-results";
            empty.id = "spoiler-no-results";
            empty.textContent = "No matches for \"" + query.trim() + "\".";
            contentEl.appendChild(empty);
        }
    } else if (existingEmpty) {
        existingEmpty.parentNode.removeChild(existingEmpty);
    }

    if (countEl && searchable.length > 0) {
        countEl.textContent = visibleCount + " / " + searchable.length + " entries";
    }
}

function openDownloads() {
    wsnd.play("seDecide");
    footerText();
    document.getElementById('toDownloads').style.backgroundColor = "#525252";
    document.getElementById('toDownloads').style.color = "#fff";
    var downloadsTimeout = setTimeout(function() {
        document.getElementsByClassName('page0')[0].style.opacity = 0;
        document.getElementsByClassName('page0')[0].style.display = "none";
        document.getElementsByClassName('page12')[0].style.display = "block";
        document.getElementsByClassName('page12')[0].style.opacity = 1;
        document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Downloads";
        document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
        document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
        pageNum = 12;
        ensureHistoricalDownloadsButton();
        var downloadsItems = menuItemsInScope();
        var downloadsFirstFocus = downloadsItems.filter(function(el) {
            return !el.classList.contains("hd-open-btn");
        })[0] || downloadsItems[0];
        if (downloadsFirstFocus) {
            downloadsFirstFocus.focus();
        }
        clearTimeout(downloadsTimeout);
    }, 100);
}

function closeDownloads() {
    wsnd.play("seBack");
    document.getElementsByClassName('page12')[0].style.opacity = 0;
    document.getElementsByClassName('page12')[0].style.display = "none";
    document.getElementsByClassName('page0')[0].style.display = "block";
    hdSetOpenBtnVisible(false);
    document.getElementsByClassName('page0')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "";
    document.getElementById('toDownloads').style.backgroundColor = "";
    document.getElementById('toDownloads').style.color = "";
    document.getElementById('toDownloads').focus();
    pageNum = 0;
}

function openCredits() {
    wsnd.play("seDecide");
    footerText();
    document.getElementById('toCredits').style.backgroundColor = "#525252";
    document.getElementById('toCredits').style.color = "#fff";
    var creditsTimeout = setTimeout(function() {
        document.getElementsByClassName('page0')[0].style.opacity = 0;
        document.getElementsByClassName('page0')[0].style.display = "none";
        document.getElementsByClassName('page13')[0].style.display = "block";
        document.getElementsByClassName('page13')[0].style.opacity = 1;
        if (typeof renderCredits === "function") { renderCredits(); }
        document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "Credits";
        document.getElementsByClassName('btn-operation')[0].style.opacity = 0;
        document.getElementsByClassName('btn-operation')[1].style.opacity = 1;
        pageNum = 13;
        var creditsFirstFocus = menuItemsInScope()[0];
        if (creditsFirstFocus) {
            creditsFirstFocus.focus();
        }
        clearTimeout(creditsTimeout);
    }, 100);
}

function closeCredits() {
    wsnd.play("seBack");
    document.getElementsByClassName('page13')[0].style.opacity = 0;
    document.getElementsByClassName('page13')[0].style.display = "none";
    document.getElementsByClassName('page0')[0].style.display = "block";
    document.getElementsByClassName('page0')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[0].style.opacity = 1;
    document.getElementsByClassName('btn-operation')[1].style.opacity = 0;
    document.getElementsByClassName('page-title')[0].getElementsByTagName('span')[0].innerHTML = "";
    document.getElementById('toCredits').style.backgroundColor = "";
    document.getElementById('toCredits').style.color = "";
    document.getElementById('toCredits').focus();
    pageNum = 0;
}

function basicMov(num) {
    if (action1SE) {
        wsnd.play("UiCursor");
    } else {
        action1SE = true;
    }
    clearTimeout(playReport15to38);
    clearTimeout(basicTimeout2);
    clearTimeout(basicTimeout3);
    document.getElementsByClassName("action-mov")[0].style.backgroundImage = "url(../../video/action" + num + "_0.webp)";
    document.getElementById('basic-title').getElementsByTagName('span')[0].style.opacity = 0;
    var basicTitle = document.getElementById('basic-title').getElementsByTagName('span')[0];
    var leftDesc = document.getElementsByClassName('joycon-lr-desc')[0].getElementsByTagName('span')[0];
    var rightDesc = document.getElementsByClassName('joycon-side-desc')[0].getElementsByTagName('span')[0];
    var regExp = new RegExp("../../img/", "g");
    basicTitle.innerHTML = document.getElementsByClassName('action-desc')[0].getElementsByTagName('h2')[num - 1].innerHTML;
    leftDesc.innerHTML = document.getElementsByClassName('action-desc')[0].getElementsByClassName('action-ms')[num - 1].innerHTML;
    document.getElementById('action' + num).getElementsByTagName('img')[0].style.animationName = "focus-thmb-up1";
    if (num == 8) {
        rightDesc.innerHTML = "―";
    } else {

        rightDesc.innerHTML = document.getElementsByClassName('action-desc')[0].getElementsByClassName('action-ms')[num - 1].innerHTML.replace(regExp, "../../img/two-play-");
    }

    if ((num > 5 && num < 13) || num > 22) {
        // The original manual gated these thumbnails behind a "not open
        // yet" placeholder using tftext[2][...], populated from URL query
        // params on Nintendo's own hosting. This fork's tftext is just
        // location.href.split("?") - never more than a couple of entries -
        // so that check always threw a TypeError before it could run.
        // Nothing here is progressively unlocked, so both branches did the
        // same thing anyway; just do it once, unconditionally.
        basicTimeout2 = setTimeout(function() {
            imgload1.src = "../../video/action" + num + ".webp";
            basicTimeout3 = setTimeout(function() {
                document.getElementsByClassName("action-mov")[0].style.backgroundImage = "url(../../video/action" + num + ".webp)";
                releasePreloader(imgload1);
                clearTimeout(basicTimeout3);
            }, 200);
            clearTimeout(basicTimeout2);
        }, 100);
        playReport15to38 = setTimeout(function() {
            playReportCount(num + 14);
            var removeplayReport15to38 = setTimeout(function() {
                clearTimeout(playReport15to38, removeplayReport15to38);
            }, 100);
        }, 2000);
    }
    var basicTimeout1 = setTimeout(function() {
        basicTitle.style.opacity = 1;
        clearTimeout(basicTimeout1);
    }, 100);
}

function randomizerAbilityMov(num, el) {
    if (randomizerMove1SE) {
        wsnd.play("UiCursor");
    } else {
        randomizerMove1SE = true;
    }
    clearTimeout(randomizerMoveTimeout2);
    clearTimeout(randomizerMoveTimeout3);

    // Scope every lookup to the page the focused thumbnail actually lives
    // on. The old code used getElementsByClassName(...)[2] and the fixed
    // ID "randomizer-basic-title", which always pointed at the standard
    // page - so on the motion-free page nothing ever updated.
    var name = randomizerVariantOf(el || document.activeElement);
    randomizerVariant = name;
    var variant = randomizerVariantFor(name);
    var page = randomizerPageEl(name);
    if (!page) {
        return;
    }

    var ability = RANDOMIZER_ABILITIES[num - 1];
    var videoUrl = "../../video/randomizerabilities/" + ability.video + ".webp";

    var titleBar = page.getElementsByClassName("top-bar")[0];
    var randomizerTitle = titleBar.getElementsByTagName("span")[0];
    var descBlock = page.getElementsByClassName("action-desc")[0];
    var leftDesc = page.getElementsByClassName("joycon-lr-desc")[0]
        .getElementsByTagName("span")[0];
    var rightDesc = page.getElementsByClassName("joycon-side-desc")[0]
        .getElementsByTagName("span")[0];
    var mov = page.getElementsByClassName("action-mov")[0];

    randomizerTitle.style.opacity = 0;
    randomizerTitle.innerHTML =
        descBlock.getElementsByTagName("h2")[num - 1].innerHTML;
    leftDesc.innerHTML =
        descBlock.getElementsByClassName("action-ms")[num - 1].innerHTML;
    // Right side gets its own independent description text (see the
    // "action-ms-right" entries in the Randomizer Movement action-desc
    // block), instead of mirroring the left side.
    rightDesc.innerHTML =
        descBlock.getElementsByClassName("action-ms-right")[num - 1].innerHTML;

    var thumb = document.getElementById("rmove" + num + variant.suffix);
    if (thumb) {
        thumb.getElementsByTagName("img")[0].style.animationName =
            "focus-thmb-up1";
    }

    randomizerMoveTimeout2 = setTimeout(function() {
        // Five of the 21 ability clips aren't shipped yet; preloadMovie
        // swaps in the "not available" still after one failed request and
        // remembers it, instead of 404ing again on every focus.
        preloadMovie(videoUrl, function(resolvedUrl) {
            // Bail out if focus moved on while the clip was loading.
            if (randomizerVariant !== name) {
                return;
            }
            mov.style.backgroundImage = "url(" + resolvedUrl + ")";
        });
        clearTimeout(randomizerMoveTimeout2);
    }, 100);

    var randomizerMoveTimeout1 = setTimeout(function() {
        randomizerTitle.style.opacity = 1;
        clearTimeout(randomizerMoveTimeout1);
    }, 100);
}


function captureMov(num) {
    if (capture1SE) {
        wsnd.play("UiCursor");
    } else {
        capture1SE = true;
    }
    clearTimeout(playReport39to62);
    clearTimeout(captureTimeout2);
    clearTimeout(captureTimeout3);
    document.getElementsByClassName("action-mov")[1].style.backgroundImage = "url(../../video/capture" + num + "_0.webp)";
    document.getElementById('capture-title').getElementsByTagName('span')[0].style.opacity = 0;
    var captureTitle = document.getElementById('capture-title').getElementsByTagName('span')[0];
    var leftDesc = document.getElementsByClassName('joycon-lr-desc')[1].getElementsByTagName('span')[0];
    var rightDesc = document.getElementsByClassName('joycon-side-desc')[1].getElementsByTagName('span')[0];
    // Per-<img> instead of a blind string replace so the R-stick icon (which
    // has no "two-play-r-stick-white.png" asset) can be special-cased into
    // its two-player stand-in pair right as the "two-play-" prefix would
    // otherwise be applied, rather than patching a broken src afterward.
    // Mirrors captureMovMotion()'s same fix for the Motion-Free Capture page.
    var imgRegExp = /<img\b[^>]*?src="\.\.\/\.\.\/img\/([^"]+)"[^>]*?\/?>/g;
    captureTitle.innerHTML = document.getElementsByClassName('action-desc')[1].getElementsByTagName('h2')[num - 1].innerHTML;
    leftDesc.innerHTML = document.getElementsByClassName('action-desc')[1].getElementsByClassName('capture-ms')[num - 1].innerHTML;
    rightDesc.innerHTML = document.getElementsByClassName('action-desc')[1].getElementsByClassName('capture-ms')[num - 1].innerHTML.replace(imgRegExp, function(tag, filename) {
        if (filename === "r-stick-white.png") {
            return tag.replace(filename, "two-play-stick-white-static.png") + "+" + tag.replace(filename, "two-play-x-button-white.png");
        }
        return tag.replace("../../img/", "../../img/two-play-");
    });
    document.getElementById('capture' + num).getElementsByTagName('img')[0].style.animationName = "focus-thmb-up1";

    // See basicMov()'s comment above - tftext[3][...] always threw here
    // (this fork's tftext never has that many entries), so this always
    // takes the "unlocked" path anyway; just do it unconditionally.
    captureTimeout2 = setTimeout(function() {
        imgload1.src = "../../video/capture" + num + ".webp";
        captureTimeout3 = setTimeout(function() {
            document.getElementsByClassName("action-mov")[1].style.backgroundImage = "url(../../video/capture" + num + ".webp)";
            releasePreloader(imgload1);
            clearTimeout(captureTimeout3);
        }, 200);

        clearTimeout(captureTimeout2);
    }, 100);

    playReport39to62 = setTimeout(function() {
        playReportCount(num + 38);
        var removeplayReport39to62 = setTimeout(function() {
            clearTimeout(playReport39to62, removeplayReport39to62);
        }, 100);
    }, 2000);

    var captureTimeout1 = setTimeout(function() {
        document.getElementById('capture-title').getElementsByTagName('span')[0].style.opacity = 1;
        clearTimeout(captureTimeout1);
    }, 100);
}


/**
 * Motion-Free Capture's own captureMov() - same logic, but scoped to
 * #page-randomizer-capture-motion and its "-motion"-suffixed ids instead
 * of the hard-coded global "action-mov"/"action-desc" indices and bare
 * "captureN" ids that captureMov() uses for the Classic guide's page5.
 */
function captureMovMotion(num) {
    if (captureMotion1SE) {
        wsnd.play("UiCursor");
    } else {
        captureMotion1SE = true;
    }
    clearTimeout(captureMotionTimeout2);
    clearTimeout(captureMotionTimeout3);
    var page = document.getElementById('page-randomizer-capture-motion');
    var mov = page.getElementsByClassName("action-mov")[0];
    var descBlock = page.getElementsByClassName('action-desc')[0];
    var captureTitle = document.getElementById('capture-title-motion').getElementsByTagName('span')[0];
    var leftDesc = page.getElementsByClassName('joycon-lr-desc')[0].getElementsByTagName('span')[0];
    var rightDesc = page.getElementsByClassName('joycon-side-desc')[0].getElementsByTagName('span')[0];
    // Per-<img> instead of a blind string replace so the R-stick icon (which
    // has no "two-play-r-stick-white.png" asset) can be special-cased into
    // its two-player stand-in pair right as the "two-play-" prefix would
    // otherwise be applied, rather than patching a broken src afterward.
    var imgRegExp = /<img\b[^>]*?src="\.\.\/\.\.\/img\/([^"]+)"[^>]*?\/?>/g;

    mov.style.backgroundImage = "url(../../video/capture" + num + "_0.webp)";
    captureTitle.style.opacity = 0;
    captureTitle.innerHTML = descBlock.getElementsByTagName('h2')[num - 1].innerHTML;
    leftDesc.innerHTML = descBlock.getElementsByClassName('capture-ms')[num - 1].innerHTML;
    rightDesc.innerHTML = descBlock.getElementsByClassName('capture-ms')[num - 1].innerHTML.replace(imgRegExp, function(tag, filename) {
        if (filename === "r-stick-white.png") {
            return tag.replace(filename, "two-play-stick-white-static.png") + "+" + tag.replace(filename, "two-play-x-button-white.png");
        }
        return tag.replace("../../img/", "../../img/two-play-");
    });
    document.getElementById('capture' + num + '-motion').getElementsByTagName('img')[0].style.animationName = "focus-thmb-up1";

    // See basicMov()'s comment - tftext[3][...] always threw here (this
    // fork's tftext never has that many entries), so this always took the
    // "unlocked" path anyway; just do it unconditionally.
    captureMotionTimeout2 = setTimeout(function() {
        imgload1.src = "../../video/capture" + num + ".webp";
        captureMotionTimeout3 = setTimeout(function() {
            mov.style.backgroundImage = "url(../../video/capture" + num + ".webp)";
            releasePreloader(imgload1);
            clearTimeout(captureMotionTimeout3);
        }, 200);

        clearTimeout(captureMotionTimeout2);
    }, 100);

    // NOTE: intentionally not calling playReportCount() here - the
    // existing counter IDs (39-62) are already assigned to page5's
    // captures, and this page needs its own free counter IDs once some
    // are picked.

    var captureMotionTimeout1 = setTimeout(function() {
        captureTitle.style.opacity = 1;
        clearTimeout(captureMotionTimeout1);
    }, 100);
}


function playReportCount(obj) {
    // Analytics-only call to the Switch nx.js API - never let a missing/
    // failed nx.js block whatever button action triggered this.
    try {
        window.nx.playReport.incrementCounter(parseInt(obj));
    } catch (e) {}
}

/**
 * ---- Moon Placements autofill panel (Captures / Abilities / Moon Rock Key) ----
 *
 * Only shown on the "Moon Placements by Final Location" page, next to
 * the "N entries" count. Lets the player jump straight to every check
 * that grants a given capture/ability, or to a given kingdom's Moon
 * Rock Key moon, without typing.
 */

/** Header icon for each of the 3 autofill groups. Adjust these filenames if the actual img/spoiler assets differ. */
var AUTOFILL_SECTION_ICON = {
    captures: "capturegoomba.png",
    abilities: "AbilityGP.png",
    moonRockKey: "moonrockkey.png"
};

var spoilerAutofillBuilt = false;
var spoilerAutofillAvailable = false;

/** Shows/hides the Autofill button based on whether the active section supports it (called from renderSpoilerSection). */
function setSpoilerAutofillAvailable(available) {
    spoilerAutofillAvailable = available;
    var btn = document.getElementById('spoiler-autofill-btn');
    if (btn) {
        btn.style.display = available ? "inline-block" : "none";
    }
    if (!available) {
        closeSpoilerAutofillPanel();
    }
    placeSpoilerSearchInput(available);
}

/**
 * Where the typeable search box lives. On sections that have the Search
 * button, the box sits at the bottom of that button's dropdown panel.
 * On every other section (no Search button) it stays in the toolbar so
 * it's still usable.
 */
function placeSpoilerSearchInput(inPanel) {
    var input = document.getElementById('spoiler-search');
    if (!input) {
        return;
    }
    if (inPanel) {
        buildSpoilerAutofillPanel();
        var slot = document.getElementById('spoiler-autofill-search-slot');
        if (slot && input.parentNode !== slot) {
            slot.appendChild(input);
        }
    } else {
        var toolbar = document.getElementById('spoiler-toolbar');
        var countEl = document.getElementById('spoiler-count');
        if (toolbar && input.parentNode !== toolbar) {
            toolbar.insertBefore(input, countEl || toolbar.firstChild);
        }
    }
}

function buildSpoilerAutofillPanel() {
    if (spoilerAutofillBuilt) {
        return;
    }
    var panel = document.getElementById('spoiler-autofill-panel');
    if (!panel) {
        return;
    }

    var captureNames = Object.keys(CAPTURE_ICON_FILENAMES);
    var abilityNames = Object.keys(ABILITY_ICON_FILENAMES);

    panel.innerHTML =
        spoilerAutofillGroupHtml("captures", "Captures", AUTOFILL_SECTION_ICON.captures, captureNames.map(function(name) {
            return { label: name, icon: moonPlacementIconSrc(captureIconName(name)), search: name, exact: true };
        })) +
        spoilerAutofillGroupHtml("abilities", "Abilities", AUTOFILL_SECTION_ICON.abilities, abilityNames.map(function(name) {
            return { label: name, icon: moonPlacementIconSrc(abilityIconName(name)), search: name, exact: true };
        })) +
        spoilerAutofillGroupHtml("moonRockKey", "Moon Rock Key", AUTOFILL_SECTION_ICON.moonRockKey, MOON_ROCK_KEY_KINGDOMS.map(function(name) {
            return { label: name, icon: moonPlacementIconSrc(kingdomIconKey(name)), search: name + "'s Moon Rock Key", exact: false };
        }));

    // Search box slot pinned to the bottom of the panel (see placeSpoilerSearchInput).
    var searchSlot = document.createElement("div");
    searchSlot.className = "spoiler-autofill-search-slot";
    searchSlot.id = "spoiler-autofill-search-slot";
    panel.appendChild(searchSlot);

    spoilerAutofillBuilt = true;
}

function spoilerAutofillGroupHtml(groupId, label, headerIconFile, items) {
    var headerIconSrc = SPOILER_ICON_BASE + headerIconFile;
    var itemsHtml = items.map(function(item) {
        var safeSearch = item.search.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
        return '<div class="spoiler-autofill-item" tabindex="0" data-autofill-search="' + safeSearch + '" data-autofill-exact="' + (item.exact ? "1" : "0") + '" onclick="applySpoilerAutofill(this.getAttribute(\'data-autofill-search\'), this.getAttribute(\'data-autofill-exact\') === \'1\')">' +
            '<img src="' + item.icon + '" alt="" />' +
            '<span>' + item.label + '</span>' +
            '</div>';
    }).join("");

    return '<div class="spoiler-autofill-section">' +
        '<div class="spoiler-autofill-section-header" tabindex="0" onclick="toggleSpoilerAutofillGroup(\'' + groupId + '\')">' +
        '<img src="' + headerIconSrc + '" alt="" />' +
        '<span>' + label + '</span>' +
        '<span class="spoiler-autofill-caret" id="spoiler-autofill-caret-' + groupId + '">▼</span>' +
        '</div>' +
        '<div class="spoiler-autofill-grid" id="spoiler-autofill-grid-' + groupId + '">' + itemsHtml + '</div>' +
        '</div>';
}

function toggleSpoilerAutofillGroup(groupId) {
    wsnd.play("UiCursor");
    var grid = document.getElementById('spoiler-autofill-grid-' + groupId);
    var caret = document.getElementById('spoiler-autofill-caret-' + groupId);
    if (!grid) {
        return;
    }
    var open = grid.classList.toggle("open");
    if (caret) {
        caret.textContent = open ? "▲" : "▼";
    }
}

function toggleSpoilerAutofillPanel() {
    if (!spoilerAutofillAvailable) {
        return;
    }
    var panel = document.getElementById('spoiler-autofill-panel');
    if (!panel) {
        return;
    }
    if (panel.style.display === "block") {
        closeSpoilerAutofillPanel();
    } else {
        openSpoilerAutofillPanel();
    }
}

function openSpoilerAutofillPanel() {
    buildSpoilerAutofillPanel();
    wsnd.play("seDecide");
    var panel = document.getElementById('spoiler-autofill-panel');
    var backdrop = document.getElementById('spoiler-autofill-backdrop');
    if (panel) {
        panel.style.display = "block";
    }
    if (backdrop) {
        backdrop.style.display = "block";
    }
    var firstHeader = panel && panel.querySelector('.spoiler-autofill-section-header');
    if (firstHeader) {
        firstHeader.focus();
    }
}

function closeSpoilerAutofillPanel() {
    var panel = document.getElementById('spoiler-autofill-panel');
    var backdrop = document.getElementById('spoiler-autofill-backdrop');
    if (panel) {
        panel.style.display = "none";
    }
    if (backdrop) {
        backdrop.style.display = "none";
    }
}

/** Called when a capture/ability/kingdom item is clicked: fills the search box and applies the filter. */
function applySpoilerAutofill(searchText, exact) {
    wsnd.play("seDecide");
    var searchBox = document.getElementById('spoiler-search');
    if (searchBox) {
        searchBox.value = searchText;
    }
    filterSpoilerContent(searchText, exact);
    closeSpoilerAutofillPanel();
}


/* ==================================================================
 * Historical Downloads
 * Top-left button on the Downloads page -> date list (oldest first,
 * no time shown) -> pick Switch or Emulator -> Changelog underneath.
 * Files live in downloads/extradownloads/<folder>/ :
 *   Changelog.txt, SMO-Randomizer-Switch-SP.zip, SMO-Randomizer-Emulator-SP.zip
 * To add a release later, just add its folder name to HD_FOLDERS.
 * ================================================================== */
var HD_FILES = {
    "switch": "SMO-Randomizer-Switch-SP.zip",
    "emulator": "SMO-Randomizer-Emulator-SP.zip",
    "changelog": "Changelog.txt"
};
var HD_FOLDERS = [
    "2026-11-24 11_50", "2026-11-27 2_53", "2026-11-17 13_35", "2026-11-21 11_04",
    "2026-11-14 5_28", "2026-11-17 9_04", "2026-10-23 3_03", "2026-10-30 1_43",
    "2026-11-10 4_08", "2026-07-30 14_35", "2026-08-10 9_53", "2026-10-01 10_55",
    "2026-07-01 14_05", "2026-07-06 9_57", "2026-07-06 15_31", "2026-07-12 9_29",
    "2026-07-15 8_08", "2026-09-05 9_52", "2026-10-17 4_02", "2026-11-29 12_27",
    "2026-04-22 16_00", "2026-05-04 12-43", "2026-05-10 12_06", "2026-05-10 14_12",
    "2026-05-29 6_33", "2026-05-29 13_41", "2026-05-29 15_26", "2026-06-03 9_35",
    "2026-04-08 11-59", "2026-04-09 12-12", "2026-04-10 16-46", "2026-04-11 10-17",
    "2026-04-12 14-35", "2026-04-14 12-02", "2026-04-22 10-01", "2026-04-22 14-53",
    "V1-SMO-Randomizer-Server"
];

var hdFolderList = HD_FOLDERS.slice();
var hdLoaded = false;
var hdEntries = null;
var hdBuilt = false;
var hdSelected = null;
var hdChangelogToken = 0;

function hdBuildEntries() {
    if (hdEntries) {
        return hdEntries;
    }
    var list = [];
    var custom = [];
    hdFolderList.forEach(function(name) {
        var m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2})[_-](\d{2})$/.exec(name);
        if (!m) {
            // Doesn't follow the "YYYY-MM-DD H_MM" format: shown after all
            // the dated releases, each on its own line (see .hd-custom).
            custom.push({folder: name, date: null, sortKey: "", label: name, custom: true});
            return;
        }
        var hh = ("0" + m[4]).slice(-2);
        list.push({
            folder: name,
            date: m[1] + "-" + m[2] + "-" + m[3],
            sortKey: m[1] + m[2] + m[3] + hh + m[5],
            label: m[1] + "-" + m[2] + "-" + m[3]
        });
    });
    // Only days with more than one release show a time (12-hour, e.g.
    // "2026-05-10" over "2:12 PM") so same-day releases can be told apart;
    // every other day is just the date.
    var perDate = {};
    list.forEach(function(en) {
        perDate[en.date] = (perDate[en.date] || 0) + 1;
    });
    list.forEach(function(en) {
        if (perDate[en.date] > 1) {
            var h = parseInt(en.sortKey.substr(8, 2), 10);
            var mm = en.sortKey.substr(10, 2);
            var ampm = h >= 12 ? "PM" : "AM";
            var h12 = h % 12 === 0 ? 12 : h % 12;
            en.label = en.date + "\n" + h12 + ":" + mm + " " + ampm;
        }
    });
    list.sort(function(a, b) {
        return a.sortKey < b.sortKey ? -1 : 1; // oldest first
    });
    custom.sort(function(a, b) {
        return a.folder.localeCompare(b.folder);
    });
    list = list.concat(custom);
    hdEntries = list;
    return list;
}

var HD_GITHUB = { owner: "DaDev123", repo: "Rando-Releases", branch: "main", path: "downloads/extradownloads" };

// Older releases are .rar, newer ones are -SP.zip, so the real filenames
// are looked up per folder (entry.files) and these are only the guesses.
var HD_CANDIDATES = {
    "switch": ["SMO-Randomizer-Switch-SP.zip", "SMO-Randomizer-Switch.rar", "SMO-Randomizer-Switch.zip"],
    "emulator": ["SMO-Randomizer-Emulator-SP.zip", "SMO-Randomizer-Emulator.rar", "SMO-Randomizer-Emulator.zip"]
};

function hdFilePath(entry, key) {
    var name = (entry.files && entry.files[key]) || HD_FILES[key];
    return HD_GITHUB.path + "/" + encodeURIComponent(entry.folder) + "/" + encodeURIComponent(name).replace(/%2B/g, "+");
}

function hdProbe(entry, key, list, i, done) {
    if (i >= list.length) {
        done(null);
        return;
    }
    var saved = entry.files;
    entry.files = (saved || {});
    var probeFiles = {};
    probeFiles[key] = list[i];
    var url = "https://raw.githubusercontent.com/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/" +
        HD_GITHUB.branch + "/" + HD_GITHUB.path + "/" + encodeURIComponent(entry.folder) + "/" + encodeURIComponent(list[i]);
    entry.files = saved;
    fetch(url, {method: "HEAD"}).then(function(r) {
        if (r.ok) {
            done(list[i]);
        } else {
            hdProbe(entry, key, list, i + 1, done);
        }
    }).catch(function() {
        hdProbe(entry, key, list, i + 1, done);
    });
}

// Finds the real Switch/Emulator filenames in a release folder.
// GitHub folder listing first, then probing the known name patterns.
function hdResolveFiles(entry, done) {
    if (entry.filesResolved) {
        done();
        return;
    }
    function finish(files) {
        if (files && (files["switch"] || files["emulator"])) {
            entry.files = files;
            entry.filesResolved = true;
        }
        done();
    }
    function viaProbe() {
        var found = {};
        hdProbe(entry, "switch", HD_CANDIDATES["switch"], 0, function(sw) {
            if (sw) { found["switch"] = sw; }
            hdProbe(entry, "emulator", HD_CANDIDATES["emulator"], 0, function(em) {
                if (em) { found["emulator"] = em; }
                finish(found);
            });
        });
    }
    try {
        fetch("https://api.github.com/repos/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/contents/" +
              HD_GITHUB.path + "/" + encodeURIComponent(entry.folder) + "?ref=" + HD_GITHUB.branch).then(function(r) {
            if (!r.ok) {
                throw new Error("HTTP " + r.status);
            }
            return r.json();
        }).then(function(items) {
            var files = {};
            (items || []).forEach(function(it) {
                if (it.type !== "file") { return; }
                if (/switch/i.test(it.name) && !/changelog/i.test(it.name)) { files["switch"] = it.name; }
                else if (/emulator/i.test(it.name)) { files["emulator"] = it.name; }
            });
            if (files["switch"] || files["emulator"]) {
                finish(files);
            } else {
                viaProbe();
            }
        }).catch(viaProbe);
    } catch (e) {
        viaProbe();
    }
}

// Download link: github.com/<repo>/raw/... also resolves Git LFS files.
function hdUrl(entry, key) {
    return "https://github.com/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/raw/" + HD_GITHUB.branch + "/" + hdFilePath(entry, key);
}

function hdRawUrl(entry, key) {
    return "https://raw.githubusercontent.com/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/" + HD_GITHUB.branch + "/" + hdFilePath(entry, key);
}

function hdMediaUrl(entry, key) {
    return "https://media.githubusercontent.com/media/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/" + HD_GITHUB.branch + "/" + hdFilePath(entry, key);
}

function hdJsdelivrUrl(entry, key) {
    return "https://cdn.jsdelivr.net/gh/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "@" + HD_GITHUB.branch + "/" + hdFilePath(entry, key);
}

function hdFileUrlByName(entry, name) {
    return "https://github.com/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/raw/" + HD_GITHUB.branch + "/" +
        HD_GITHUB.path + "/" + encodeURIComponent(entry.folder) + "/" + encodeURIComponent(name).replace(/%2B/g, "+");
}

function hdFolderTreeUrl(entry) {
    return "https://github.com/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/tree/" + HD_GITHUB.branch + "/" +
        HD_GITHUB.path + "/" + encodeURIComponent(entry.folder);
}

// Folders that don't follow the dated format (e.g. the server release) can
// hold any files, so every file except the changelog gets its own button.
function hdListCustomFiles(entry, done) {
    if (entry.customLoaded) {
        done();
        return;
    }
    function finish(names) {
        entry.customFiles = names;
        entry.customLoaded = !!names;
        done();
    }
    try {
        fetch("https://api.github.com/repos/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/contents/" +
              HD_GITHUB.path + "/" + encodeURIComponent(entry.folder) + "?ref=" + HD_GITHUB.branch).then(function(r) {
            if (!r.ok) {
                throw new Error("HTTP " + r.status);
            }
            return r.json();
        }).then(function(items) {
            finish((items || []).filter(function(it) {
                return it.type === "file" && !/^changelog/i.test(it.name);
            }).map(function(it) {
                return it.name;
            }));
        }).catch(function() {
            finish(null);
        });
    } catch (e) {
        finish(null);
    }
}

function hdRenderCustomButtons(entry) {
    var box = document.getElementById("hd-dl-custom");
    box.innerHTML = "";
    function add(text, href) {
        var a = document.createElement("a");
        a.className = "download-btn hd-btn hd-item";
        a.textContent = text;
        a.setAttribute("href", href);
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener");
        box.appendChild(a);
    }
    if (entry.customFiles && entry.customFiles.length) {
        entry.customFiles.forEach(function(name) {
            add("Download " + name, hdFileUrlByName(entry, name));
        });
    } else {
        add("Open folder on GitHub", hdFolderTreeUrl(entry));
    }
}

function hdSetOpenBtnVisible(show) {
    var btn = document.querySelector(".hd-open-btn");
    if (btn) {
        btn.style.display = show ? "inline-block" : "none";
    }
}

// The button is position:fixed in the top-left corner, so it takes up no
// room in the Downloads page's layout and can't push the downloads or the
// Changelog down.
function ensureHistoricalDownloadsButton() {
    hdInjectStyles();
    var btn = document.querySelector(".hd-open-btn");
    if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "download-btn hd-open-btn";
        btn.textContent = "Historical Downloads";
        btn.addEventListener("click", openHistoricalDownloads);
        document.body.appendChild(btn);
    }
    hdSetOpenBtnVisible(true);
}

function hdInjectStyles() {
    if (document.getElementById("hd-styles")) {
        return;
    }
    var css = document.createElement("style");
    css.id = "hd-styles";
    css.textContent =
        ".hd-open-btn{position:fixed;top:8px;left:8px;z-index:50;margin:0;display:none;}" +
        ".hd-btn,.hd-date,.hd-open-btn{font:inherit;color:var(--hd-accent,#e0b400);cursor:pointer;border:2px solid var(--hd-accent,#e0b400);background:rgba(224,180,0,.12);border-radius:6px;padding:8px 14px;text-decoration:none;display:inline-block;}" +
        ".hd-btn:hover,.hd-date:hover,.hd-open-btn:hover{background:rgba(224,180,0,.3);}" +
        ".hd-btn:focus,.hd-date:focus,.hd-open-btn:focus{outline:3px solid #fff;outline-offset:2px;background:rgba(224,180,0,.35);}" +
        "#historical-downloads-page{display:none;position:fixed;top:0;left:0;right:0;bottom:72px;width:auto;height:auto;max-width:none;margin:0;z-index:40;box-sizing:border-box;overflow:hidden;padding:16px 40px 8px 40px;background:#14110a;color:var(--hd-accent,#e0b400);}" +
        "#historical-downloads-page .hd-wrap{display:flex;flex-direction:column;height:100%;min-height:0;}" +
        "#historical-downloads-page .hd-dates{flex:1 1 auto;min-height:90px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));grid-auto-rows:min-content;gap:8px;overflow-y:scroll;overflow-x:hidden;padding:4px 8px 4px 4px;scrollbar-width:auto;scrollbar-color:var(--hd-accent,#e0b400) rgba(255,255,255,.1);}" +
        "#historical-downloads-page .hd-dates::-webkit-scrollbar{width:14px;}" +
        "#historical-downloads-page .hd-dates::-webkit-scrollbar-track{background:rgba(255,255,255,.1);border-radius:7px;}" +
        "#historical-downloads-page .hd-dates::-webkit-scrollbar-thumb{background:var(--hd-accent,#e0b400);border-radius:7px;}" +
        "#historical-downloads-page .hd-more{flex:0 0 auto;text-align:center;font-weight:bold;font-size:15px;padding:3px 0;margin-bottom:8px;background:linear-gradient(to bottom,rgba(224,180,0,0),rgba(224,180,0,.25));border-radius:0 0 6px 6px;}" +
        "#historical-downloads-page .hd-more.hd-hidden{visibility:hidden;}" +
        "#historical-downloads-page .hd-btn{box-sizing:border-box !important;margin:0 !important;padding:4px 10px !important;text-indent:0 !important;text-align:center !important;white-space:nowrap !important;font-size:20px !important;line-height:1.2 !important;height:auto !important;width:auto !important;min-width:0 !important;}" +
        "#historical-downloads-page .hd-date{width:100% !important;white-space:pre-line !important;min-height:78px !important;display:flex !important;align-items:center;justify-content:center;font-size:19px !important;line-height:1.25 !important;}" +
        "#historical-downloads-page .hd-date.hd-custom{grid-column:1 / span 2;overflow-wrap:anywhere;}" +
        "#historical-downloads-page .hd-sep{grid-column:1 / -1;height:2px;margin:8px 0;background:var(--hd-accent,#e0b400);border-radius:1px;}" +
        "#historical-downloads-page #hd-dl-custom{display:contents;}" +
        "#historical-downloads-page .hd-date.hd-selected{background:var(--hd-accent,#e0b400);color:#14110a;font-weight:bold;}" +
        "#historical-downloads-page .hd-versions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:10px;flex:0 0 auto;}" +
        "#historical-downloads-page .hd-chosen{font-weight:bold;}" +
        "#historical-downloads-page .hd-cl-title{font-weight:bold;margin-bottom:6px;flex:0 0 auto;}" +
        "#historical-downloads-page .hd-changelog{flex:0 1 auto;max-height:26%;min-height:70px;overflow-y:auto;margin:0;padding:10px;border:1px solid var(--hd-accent,#e0b400);border-radius:6px;background:rgba(0,0,0,.35);color:#f2e6b0;white-space:pre-wrap;word-wrap:break-word;font-family:Consolas,Menlo,monospace;font-size:.78em;user-select:text;}";
    document.head.appendChild(css);
}

// A real page: a sibling of the Downloads page (page12) that copies its
// classes, so it picks up the same page styling, and is swapped in/out
// exactly the way openDownloads/closeDownloads swap pages.
function hdBuildPage() {
    if (hdBuilt) {
        return;
    }
    hdInjectStyles();
    var root = document.createElement("div");
    root.id = "historical-downloads-page";
    var box = document.createElement("div");
    box.className = "hd-wrap";
    root.appendChild(box);

    var dates = document.createElement("div");
    dates.className = "hd-dates";
    dates.id = "hd-dates";
    box.appendChild(dates);

    var more = document.createElement("div");
    more.className = "hd-more hd-hidden";
    more.id = "hd-more";
    more.textContent = "\u25BC  More downloads below - scroll  \u25BC";
    box.appendChild(more);
    function updateMore() {
        var atEnd = dates.scrollTop + dates.clientHeight >= dates.scrollHeight - 4;
        var scrollable = dates.scrollHeight > dates.clientHeight + 4;
        more.classList.toggle("hd-hidden", !scrollable || atEnd);
    }
    dates.addEventListener("scroll", updateMore);
    window.addEventListener("resize", updateMore);
    dates.hdUpdateMore = updateMore;

    var versions = document.createElement("div");
    versions.className = "hd-versions";
    var chosen = document.createElement("span");
    chosen.className = "hd-chosen";
    chosen.id = "hd-chosen";
    versions.appendChild(chosen);
    ["switch", "emulator"].forEach(function(key) {
        var a = document.createElement("a");
        a.className = "download-btn hd-btn hd-item";
        a.id = "hd-dl-" + key;
        a.textContent = key === "switch" ? "Download Switch Version" : "Download Emulator Version";
        a.setAttribute("href", "#");
        versions.appendChild(a);
    });
    var customBox = document.createElement("span");
    customBox.id = "hd-dl-custom";
    versions.appendChild(customBox);
    box.appendChild(versions);

    var clTitle = document.createElement("div");
    clTitle.className = "hd-cl-title";
    clTitle.textContent = "Changelog";
    box.appendChild(clTitle);
    var pre = document.createElement("pre");
    pre.className = "hd-changelog";
    pre.id = "hd-changelog";
    box.appendChild(pre);

    document.body.appendChild(root);
    hdBuilt = true;
}

function hdRenderDates() {
    var dates = document.getElementById("hd-dates");
    dates.innerHTML = "";
    hdBuildEntries().forEach(function(entry) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "download-btn hd-btn hd-date hd-item";
        b.textContent = entry.label;
        if (entry.custom) {
            b.className += " hd-custom";
            var sep = document.createElement("div");
            sep.className = "hd-sep";
            dates.appendChild(sep);
        }
        b.setAttribute("data-folder", entry.folder);
        b.addEventListener("click", function() {
            hdSelect(entry);
        });
        dates.appendChild(b);
    });
    if (dates.hdUpdateMore) {
        dates.hdUpdateMore();
        setTimeout(dates.hdUpdateMore, 0);
    }
}

/**
 * Scans the release repo's downloads/extradownloads/ folder through the
 * GitHub API, so new folders show up with nothing to maintain. Falls back
 * to the built-in HD_FOLDERS list if the API can't be reached.
 */
function hdLoadFolders(done) {
    function finish(list) {
        if (list && list.length) {
            hdFolderList = list;
        }
        hdEntries = null;
        hdLoaded = true;
        done();
    }
    try {
        fetch("https://api.github.com/repos/" + HD_GITHUB.owner + "/" + HD_GITHUB.repo + "/contents/" +
              HD_GITHUB.path + "?ref=" + HD_GITHUB.branch).then(function(r) {
            if (!r.ok) {
                throw new Error("HTTP " + r.status);
            }
            return r.json();
        }).then(function(items) {
            finish((items || []).filter(function(it) {
                return it.type === "dir";
            }).map(function(it) {
                return it.name;
            }));
        }).catch(function() {
            finish(null);
        });
    } catch (e) {
        finish(null);
    }
}

function hdIsLfsPointer(text) {
    return /^version https:\/\/git-lfs\.github\.com\/spec\/v1/.test(text || "");
}

function hdXhrText(url) {
    return new Promise(function(resolve, reject) {
        var x = new XMLHttpRequest();
        x.onload = function() {
            if (x.status >= 200 && x.status < 300) {
                resolve(x.responseText);
            } else {
                reject(new Error("HTTP " + x.status));
            }
        };
        x.onerror = function() { reject(new Error("network")); };
        x.open("GET", url, true);
        x.send();
    });
}

function hdFetchText(url) {
    var p;
    if (typeof fetch === "function") {
        p = fetch(url).then(function(r) {
            if (!r.ok) {
                throw new Error("HTTP " + r.status);
            }
            return r.text();
        }).catch(function() {
            return hdXhrText(url);
        });
    } else {
        p = hdXhrText(url);
    }
    return p.then(function(text) {
        if (hdIsLfsPointer(text)) {
            throw new Error("LFS pointer");
        }
        return text;
    });
}

function hdSelect(entry) {
    hdSelected = entry;
    var btns = document.querySelectorAll("#hd-dates .hd-date");
    for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("hd-selected", btns[i].getAttribute("data-folder") === entry.folder);
    }
    document.getElementById("hd-chosen").textContent = entry.label.replace(/\n/g, " \u00b7 ") + ":";
    document.getElementById("hd-dl-custom").innerHTML = "";
    ["switch", "emulator"].forEach(function(key) {
        var a = document.getElementById("hd-dl-" + key);
        a.setAttribute("href", hdUrl(entry, key));
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener");
        a.style.display = entry.custom ? "none" : "";
    });

    if (entry.custom) {
        hdListCustomFiles(entry, function() {
            if (hdSelected === entry) {
                hdRenderCustomButtons(entry);
            }
        });
    } else {
        hdResolveFiles(entry, function() {
            if (hdSelected !== entry) {
                return;
            }
            [["switch"], ["emulator"]].forEach(function(k) {
                var a = document.getElementById("hd-dl-" + k[0]);
                a.setAttribute("href", hdUrl(entry, k[0]));
                a.style.display = (entry.files && !entry.files[k[0]]) ? "none" : "";
            });
        });
    }

    var pre = document.getElementById("hd-changelog");
    var token = ++hdChangelogToken;
    pre.textContent = "Loading changelog...";

    function fail() {
        if (token !== hdChangelogToken) {
            return;
        }
        pre.textContent = "";
        var link = document.createElement("a");
        link.href = hdUrl(entry, "changelog");
        link.target = "_blank";
        link.style.color = "inherit";
        link.textContent = "Couldn't load the changelog here - open Changelog.txt";
        pre.appendChild(link);
    }
    function show(text) {
        if (token === hdChangelogToken) {
            pre.textContent = text;
            pre.scrollTop = 0;
        }
    }
    // raw (normal files) -> media (Git LFS files) -> give up
    // raw -> media (Git LFS) -> CORS proxies -> jsDelivr -> give up
    // Changelog.txt is stored in Git LFS: raw.githubusercontent.com only
    // returns a tiny pointer file, and the real text lives on
    // media.githubusercontent.com, which browsers may refuse to let a page
    // read (no CORS). The last two entries relay it through public CORS
    // proxies as a fallback.
    function viaProxy1(en, k) {
        return "https://corsproxy.io/?url=" + encodeURIComponent(hdMediaUrl(en, k));
    }
    function viaProxy2(en, k) {
        return "https://api.allorigins.win/raw?url=" + encodeURIComponent(hdMediaUrl(en, k));
    }
    var sources = [hdRawUrl, hdMediaUrl, viaProxy1, viaProxy2, hdJsdelivrUrl];
    (function tryNext(i) {
        if (i >= sources.length) {
            fail();
            return;
        }
        hdFetchText(sources[i](entry, "changelog")).then(show, function() {
            tryNext(i + 1);
        });
    })(0);
}

function openHistoricalDownloads() {
    wsnd.play("seDecide");
    hdBuildPage();
    var root = document.getElementById("historical-downloads-page");
    var main = document.getElementsByClassName("page12")[0];
    main.style.opacity = 0;
    main.style.display = "none";
    var accent = window.getComputedStyle(document.getElementsByClassName("page-title")[0].getElementsByTagName("span")[0]).color;
    if (accent && !/^rgba?\(\s*0,\s*0,\s*0/.test(accent)) {
        document.documentElement.style.setProperty("--hd-accent", accent);
    }
    root.style.display = "block";
    root.style.opacity = 1;
    hdSetOpenBtnVisible(false);
    document.getElementsByClassName("page-title")[0].getElementsByTagName("span")[0].innerHTML = "Historical Downloads";
    pageNum = 21;
    function ready() {
        hdRenderDates();
        var entries = hdBuildEntries();
        var keep = hdSelected && entries.filter(function(e) { return e.folder === hdSelected.folder; })[0];
        if (keep) {
            hdSelect(keep);
        } else if (entries.length) {
            hdSelect(entries[0]);
        }
        var target = document.querySelector("#hd-dates .hd-selected") || menuItemsInScope()[0];
        if (target) {
            target.focus();
            if (target.scrollIntoView) {
                target.scrollIntoView({block: "nearest"});
            }
        }
    }
    if (hdLoaded) {
        ready();
    } else {
        hdLoadFolders(ready);
    }
}

function closeHistoricalDownloads() {
    wsnd.play("seBack");
    var root = document.getElementById("historical-downloads-page");
    if (root) {
        root.style.opacity = 0;
        root.style.display = "none";
    }
    var main = document.getElementsByClassName("page12")[0];
    main.style.display = "block";
    main.style.opacity = 1;
    document.getElementsByClassName("page-title")[0].getElementsByTagName("span")[0].innerHTML = "Downloads";
    pageNum = 12;
    hdSetOpenBtnVisible(true);
    var openBtn = document.querySelector(".hd-open-btn");
    if (openBtn) {
        openBtn.focus();
    }
}
