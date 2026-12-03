const menuButton = document.querySelector("[data-menu-toggle]");
const nav = document.querySelector("[data-nav]");

if (menuButton && nav) {
  const setMenu = (open) => {
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.textContent = open ? "Close" : "Menu";
    nav.classList.toggle("is-collapsed", !open);
  };
  setMenu(false);
  menuButton.hidden = false;
  menuButton.addEventListener("click", () => {
    setMenu(menuButton.getAttribute("aria-expanded") !== "true");
  });
  menuButton.closest("nav").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
      setMenu(false);
      menuButton.focus();
    }
  });
}

document.querySelectorAll("[data-track]").forEach((element) => {
  element.addEventListener("click", () => {
    window.plausible?.("CTA Click", { props: { label: element.dataset.track } });
  });
});

document.querySelectorAll("[data-tabs]").forEach((group) => {
  const tablist = group.querySelector("[data-tablist]");
  const tabs = Array.from(tablist.querySelectorAll("button"));
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));

  const select = (active) => {
    tabs.forEach((tab, index) => {
      const selected = index === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[index].hidden = !selected;
    });
  };

  tablist.setAttribute("role", "tablist");
  tabs.forEach((tab, index) => {
    tab.setAttribute("role", "tab");
    panels[index].setAttribute("role", "tabpanel");
    panels[index].setAttribute("aria-labelledby", tab.id);
    panels[index].tabIndex = 0;
    tab.addEventListener("click", () => select(index));
  });
  tablist.addEventListener("keydown", (event) => {
    const current = tabs.indexOf(event.target);
    const next = {
      ArrowLeft: (current + tabs.length - 1) % tabs.length,
      ArrowRight: (current + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    select(next);
    tabs[next].focus();
  });
  select(0);
  tablist.hidden = false;
});

document.querySelectorAll("[data-workload]").forEach((tool) => {
  const controls = tool.querySelector("fieldset");
  const { clients, tasks: tasksPerClient, minutes } = controls.elements;
  const fields = [clients, tasksPerClient, minutes].map((input) => ({
    input,
    label: input.parentElement.querySelector("[data-range-value]"),
  }));
  const hours = tool.querySelector("[data-workload-hours]");
  const tasks = tool.querySelector("[data-workload-tasks]");
  const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

  const update = () => {
    fields.forEach(({ input, label }) => {
      label.value = number.format(input.valueAsNumber);
    });
    const monthlyTasks = clients.valueAsNumber * tasksPerClient.valueAsNumber;
    tasks.textContent = number.format(monthlyTasks);
    hours.textContent = number.format(monthlyTasks * minutes.valueAsNumber / 60);
  };

  controls.addEventListener("input", update);
  controls.disabled = false;
  update();
});

document.querySelectorAll("[data-dashboard]").forEach((dashboard) => {
  const rows = Array.from(dashboard.querySelectorAll("[data-task-status]"), (row) => ({
    row,
    statuses: row.dataset.taskStatus.split(" "),
  }));
  const count = dashboard.querySelector("[data-task-count]");
  const toolbar = dashboard.querySelector(".task-toolbar");
  const table = dashboard.querySelector(".tasks");

  dashboard.querySelectorAll("[data-stat]").forEach((stat) => {
    const control = document.createElement("button");
    control.type = "button";
    control.className = stat.className;
    control.dataset.taskFilter = stat.dataset.stat;
    control.setAttribute("aria-controls", table.id);
    control.setAttribute("aria-pressed", "false");
    control.append(...stat.childNodes);
    control.querySelector("strong").textContent = rows.filter(({ statuses }) => statuses.includes(stat.dataset.stat)).length;
    stat.replaceWith(control);
  });

  const controls = dashboard.querySelectorAll("[data-task-filter]");
  const showTasks = (filter) => {
    let shown = 0;
    rows.forEach(({ row, statuses }) => {
      const matches = filter === "all" || statuses.includes(filter);
      row.hidden = !matches;
      if (matches) shown += 1;
    });
    controls.forEach((control) => {
      control.setAttribute("aria-pressed", String(control.dataset.taskFilter === filter));
    });
    count.textContent = `${shown} of ${rows.length} example tasks`;
  };

  toolbar.hidden = false;
  showTasks("all");
  controls.forEach((control) => {
    control.addEventListener("click", () => showTasks(control.dataset.taskFilter));
  });
});

document.querySelectorAll("[data-early-access]").forEach((form) => {
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector("[data-form-status]");
  const emailDraft = document.createElement("a");
  emailDraft.className = "form-email-draft";
  emailDraft.textContent = "Open an email draft instead";
  emailDraft.hidden = true;
  status.after(emailDraft);
  let lastBody;
  let requestId;

  const offerEmailDraft = (body) => {
    const fields = [
      ["Name", body.name],
      ["Firm", body.firm],
      ["Role", body.role],
      ["Team size", body.teamSize],
      ["Day-to-day challenge", body.challenge],
      ["Email", body.email],
      ["Phone or WhatsApp", body.phone],
      ["Preferred meeting time", body.meetingTime],
    ];
    const message = fields.filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`).join("\r\n");
    emailDraft.href = `mailto:ceo@lambtech.in?subject=LambTech%20inquiry&body=${encodeURIComponent(message)}`;
    emailDraft.hidden = false;
  };

  button.addEventListener("click", () => {
    window.plausible?.("CTA Click", { props: { label: "Early access form button" } });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    const body = Object.fromEntries(new FormData(form));
    const serialized = JSON.stringify(body);
    if (serialized !== lastBody) {
      requestId = window.crypto?.randomUUID?.();
      lastBody = serialized;
    }

    button.disabled = true;
    emailDraft.hidden = true;
    emailDraft.removeAttribute("href");
    status.removeAttribute("data-success");
    status.textContent = "Sending your request…";

    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...body, requestId }),
      });
      const result = await response.json();
      status.textContent = result.message;
      if (response.ok && result.ok) {
        form.reset();
        lastBody = undefined;
        status.setAttribute("data-success", "");
        window.plausible?.("Form Submit", { props: { form: "Early access" } });
      } else if (response.status >= 500) {
        offerEmailDraft(body);
      }
    } catch {
      status.textContent = "We couldn’t confirm delivery. You can retry or send your request by email.";
      offerEmailDraft(body);
    } finally {
      button.disabled = false;
    }
  });
});

// Header shadow once the page scrolls.
const header = document.querySelector(".site-header");
if (header) {
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

// Fade sections in as they scroll into view.
if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const items = document.querySelectorAll(".reveal");
  if (items.length) {
    document.documentElement.classList.add("reveal-ready");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach((el) => io.observe(el));
  }
}
