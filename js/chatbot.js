/* SmartExpense assistant: a private, local chatbot for spending questions.
   It reads only the expenses stored in localStorage and never calls a server. */
(function () {
  "use strict";

  var STORAGE_KEY = "smartexpenseChat";
  var MAX_MESSAGES = 40;

  var CATEGORY_KEYWORDS = {
    Food: /\b(food|foods|eat|eating|restaurant|restaurants|lunch|dinner|breakfast|coffee|cafe|snack|snacks|groceries|grocery|pizza|meal|meals|swiggy|zomato)\b/,
    Travel: /\b(travel|trip|trips|cab|cabs|taxi|uber|ola|train|trains|flight|flights|bus|fuel|petrol|diesel|hotel|hotels|metro)\b/,
    Shopping: /\b(shopping|shop|shops|clothes|clothing|amazon|flipkart|myntra|shoes|electronics|gadget|gadgets)\b/,
    Utilities: /\b(utilities|utility|electricity|electric|water|gas|internet|broadband|wifi|recharge|mobile|phone|rent)\b/,
    Bank: /\b(bank|banks|emi|loan|loans|insurance|credit card|debit card|fees|charges|interest)\b/,
    Other: /\b(other|misc|miscellaneous)\b/,
  };

  var MONTH_INDEX = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };

  var moneyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
  var moneyExactFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  var plainAmountFormatter = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  });
  var dateFormatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  var monthYearFormatter = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  });

  function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, days) {
    var next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate() + days);
    return next;
  }

  function startOfWeek(date) {
    var day = startOfDay(date);
    var offset = (day.getDay() + 6) % 7;
    return addDays(day, -offset);
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function isValidDate(date) {
    return (
      date instanceof Date &&
      !Number.isNaN(date.getTime()) &&
      date.getFullYear() > 1900 &&
      date.getFullYear() < 2200
    );
  }

  function toISODate(date) {
    var month = String(date.getMonth() + 1).padStart(2, "0");
    var day = String(date.getDate()).padStart(2, "0");
    return date.getFullYear() + "-" + month + "-" + day;
  }

  function parseStoredDate(value) {
    if (typeof value !== "string") return null;
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return null;
    var date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return isValidDate(date) ? date : null;
  }

  function formatMoney(value) {
    var rounded = Math.round(Number(value) * 100) / 100;
    return Number.isInteger(rounded)
      ? moneyFormatter.format(rounded)
      : moneyExactFormatter.format(rounded);
  }

  function formatPlainAmount(value) {
    return plainAmountFormatter.format(Math.round(Number(value) * 100) / 100);
  }

  function formatDate(date) {
    return dateFormatter.format(date);
  }

  function formatPercent(value, total) {
    if (!total) return "0%";
    var percent = (value / total) * 100;
    if (percent > 0 && percent < 1) return "<1%";
    return Math.round(percent) + "%";
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[char];
    });
  }

  function formatMessage(text) {
    return escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function loadExpenses() {
    var stored;
    try {
      stored = JSON.parse(localStorage.getItem("expenses") || "[]");
    } catch (error) {
      stored = [];
    }
    if (!Array.isArray(stored)) return [];

    return stored
      .map(function (expense, index) {
        if (!expense) return null;
        var amount = Number(expense.amount);
        var date = parseStoredDate(expense.date);
        if (!Number.isFinite(amount) || amount <= 0 || !date) return null;
        var category = Object.prototype.hasOwnProperty.call(CATEGORY_KEYWORDS, expense.category)
          ? expense.category
          : "Other";
        return {
          amount: amount,
          category: category,
          date: date,
          description:
            typeof expense.description === "string" ? expense.description.trim() : "",
          index: index,
        };
      })
      .filter(Boolean);
  }

  function saveExpense(entry) {
    var saved;
    try {
      saved = JSON.parse(localStorage.getItem("expenses") || "[]");
    } catch (error) {
      saved = [];
    }
    if (!Array.isArray(saved)) saved = [];
    saved.push(entry);
    try {
      localStorage.setItem("expenses", JSON.stringify(saved));
      return true;
    } catch (error) {
      return false;
    }
  }

  function makeRange(label, scope, start, end) {
    return { label: label, scope: scope, start: start, end: end };
  }

  function allTimeRange() {
    return makeRange("all time", "all time", null, null);
  }

  function todayRange() {
    var today = startOfDay(new Date());
    return makeRange("today", "today", today, addDays(today, 1));
  }

  function yesterdayRange() {
    var today = startOfDay(new Date());
    return makeRange("yesterday", "yesterday", addDays(today, -1), today);
  }

  function thisWeekRange() {
    var start = startOfWeek(new Date());
    return makeRange("this week", "this week", start, addDays(start, 7));
  }

  function lastWeekRange() {
    var start = addDays(startOfWeek(new Date()), -7);
    return makeRange("last week", "last week", start, addDays(start, 7));
  }

  function thisMonthRange() {
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth(), 1);
    return makeRange(
      "this month",
      "this month",
      start,
      new Date(now.getFullYear(), now.getMonth() + 1, 1)
    );
  }

  function lastMonthRange() {
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return makeRange(
      "last month",
      "last month",
      start,
      new Date(now.getFullYear(), now.getMonth(), 1)
    );
  }

  function thisYearRange() {
    var now = new Date();
    return makeRange(
      "this year",
      "this year",
      new Date(now.getFullYear(), 0, 1),
      new Date(now.getFullYear() + 1, 0, 1)
    );
  }

  function lastYearRange() {
    var now = new Date();
    return makeRange(
      "last year",
      "last year",
      new Date(now.getFullYear() - 1, 0, 1),
      new Date(now.getFullYear(), 0, 1)
    );
  }

  function monthRange(year, month) {
    var label = monthYearFormatter.format(new Date(year, month, 1));
    return makeRange(
      "in " + label,
      label,
      new Date(year, month, 1),
      new Date(year, month + 1, 1)
    );
  }

  function detectMonth(text) {
    var match = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s*,?\s*(\d{4}))?/.exec(text);
    if (!match) return null;
    var month = MONTH_INDEX[match[1].slice(0, 3)];
    if (typeof month !== "number") return null;
    var now = new Date();
    var year = match[2] ? Number(match[2]) : now.getFullYear();
    if (!match[2] && month > now.getMonth()) year -= 1;
    return monthRange(year, month);
  }

  function detectTimeframe(text) {
    var now = new Date();
    var today = startOfDay(now);
    if (/\btoday\b/.test(text)) return todayRange();
    if (/\byesterday\b/.test(text)) return yesterdayRange();
    if (/\bthis week\b|\bcurrent week\b/.test(text)) return thisWeekRange();
    if (/\blast week\b/.test(text)) return lastWeekRange();
    if (/\bthis month\b|\bcurrent month\b/.test(text)) return thisMonthRange();
    if (/\blast month\b/.test(text)) return lastMonthRange();
    if (/\bthis year\b|\bcurrent year\b/.test(text)) return thisYearRange();
    if (/\blast year\b/.test(text)) return lastYearRange();
    if (/\b(past|last) 7 days\b|\bpast week\b/.test(text)) {
      return makeRange(
        "in the last 7 days",
        "the last 7 days",
        addDays(today, -6),
        addDays(today, 1)
      );
    }
    if (/\b(past|last) 30 days\b|\bpast month\b/.test(text)) {
      return makeRange(
        "in the last 30 days",
        "the last 30 days",
        addDays(today, -29),
        addDays(today, 1)
      );
    }
    if (/\ball time\b|\boverall\b|\bever\b/.test(text)) return allTimeRange();
    var month = detectMonth(text);
    if (month) return month;
    var yearMatch = /\b(20\d{2})\b/.exec(text);
    if (yearMatch) {
      var year = Number(yearMatch[1]);
      return makeRange(
        "in " + year,
        String(year),
        new Date(year, 0, 1),
        new Date(year + 1, 0, 1)
      );
    }
    return null;
  }

  function filterByRange(expenses, range) {
    if (!range || range.start === null) return expenses.slice();
    return expenses.filter(function (expense) {
      return expense.date >= range.start && expense.date < range.end;
    });
  }

  function sumExpenses(expenses) {
    return expenses.reduce(function (sum, expense) {
      return sum + expense.amount;
    }, 0);
  }

  function groupByCategory(expenses) {
    var totals = {};
    expenses.forEach(function (expense) {
      totals[expense.category] = (totals[expense.category] || 0) + expense.amount;
    });
    return Object.keys(totals)
      .map(function (name) {
        return { name: name, value: totals[name] };
      })
      .sort(function (a, b) {
        return b.value - a.value;
      });
  }

  function latestExpense(expenses) {
    return expenses
      .slice()
      .sort(function (a, b) {
        return b.date - a.date || b.index - a.index;
      })[0];
  }

  function detectCategories(text) {
    return Object.keys(CATEGORY_KEYWORDS).filter(function (name) {
      return CATEGORY_KEYWORDS[name].test(text);
    });
  }

  function monthIndexFromName(name) {
    return MONTH_INDEX[name.slice(0, 3)];
  }

  function buildMonthDate(day, month, yearText, today) {
    var year = yearText ? Number(yearText) : today.getFullYear();
    var date = new Date(year, month, day);
    if (!isValidDate(date) || date.getDate() !== day || date.getMonth() !== month) return null;
    if (!yearText && date > today) date = new Date(year - 1, month, day);
    return date;
  }

  function parseAddDate(text) {
    var today = startOfDay(new Date());
    if (/\bday before yesterday\b/.test(text)) return addDays(today, -2);
    if (/\byesterday\b/.test(text)) return addDays(today, -1);
    if (/\btoday\b/.test(text)) return today;
    if (/\blast month\b/.test(text)) {
      var lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, today.getDate());
      if (lastMonth.getMonth() === (today.getMonth() + 11) % 12) return lastMonth;
      return new Date(today.getFullYear(), today.getMonth(), 0);
    }
    if (/\blast week\b/.test(text)) return addDays(today, -7);
    if (/\blast year\b/.test(text)) {
      return new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
    }

    var iso = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/.exec(text);
    if (iso) {
      var isoDate = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      if (isValidDate(isoDate)) return isoDate;
    }

    var dmy = /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/.exec(text);
    if (dmy) {
      var year = Number(dmy[3]);
      if (year < 100) year += 2000;
      var dmyDate = new Date(year, Number(dmy[2]) - 1, Number(dmy[1]));
      if (isValidDate(dmyDate)) return dmyDate;
    }

    var dayMonth = /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/.exec(text);
    if (dayMonth) {
      var parsedDayMonth = buildMonthDate(
        Number(dayMonth[1]),
        monthIndexFromName(dayMonth[2]),
        dayMonth[3],
        today
      );
      if (parsedDayMonth) return parsedDayMonth;
    }

    var monthDay = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b(?:\s*,?\s*(\d{4}))?/.exec(text);
    if (monthDay) {
      var parsedMonthDay = buildMonthDate(
        Number(monthDay[2]),
        monthIndexFromName(monthDay[1]),
        monthDay[3],
        today
      );
      if (parsedMonthDay) return parsedMonthDay;
    }

    return today;
  }

  function parseAmount(text) {
    var cleaned = text
      .replace(/\b\d{1,4}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, " ")
      .replace(/\b(?:19|20)\d{2}\b/g, " ");
    var pattern = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g;
    var best = null;
    var match;
    while ((match = pattern.exec(cleaned))) {
      var value = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(value) && value > 0 && value <= 1000000000) {
        if (best === null || value > best) best = value;
      }
    }
    return best;
  }

  function datePhrase(date) {
    var today = startOfDay(new Date());
    if (isSameDay(date, today)) return "today";
    if (isSameDay(date, addDays(today, -1))) return "yesterday";
    return formatDate(date);
  }

  function noExpensesReply() {
    return {
      text: "There are no expenses saved in this browser yet. Add one from the Add expense page, or tell me something like **\"add ₹250 food today\"** and I'll log it.",
      chips: ["Add ₹250 food today", "What can you do?"],
    };
  }

  function noSpendingReply(range, expenses) {
    var last = latestExpense(expenses);
    var label = range && range.scope !== "all time" ? " " + range.label : "";
    var text = "No spending recorded" + label + ".";
    if (last) {
      text += "\nYour last expense was **" + formatMoney(last.amount) + "** on **" +
        formatDate(last.date) + "** (" + last.category + ").";
    }
    return {
      text: text,
      chips: ["Show my recent transactions", "How much did I spend this month?"],
    };
  }

  function welcomeReply(expenses) {
    if (!expenses.length) {
      return {
        text: "Hi! I'm your SmartExpense assistant. There are no expenses saved in this browser yet.\n\nAdd one from the Add expense page, or just tell me: **\"add ₹250 food today\"**.",
        chips: ["What can you do?", "How do I add an expense?", "Add ₹250 food today"],
      };
    }
    var total = sumExpenses(expenses);
    var monthTotal = sumExpenses(filterByRange(expenses, thisMonthRange()));
    return {
      text: "Hi! I can see **" + expenses.length + " expense" +
        (expenses.length === 1 ? "" : "s") + "** totalling **" + formatMoney(total) +
        "** in this browser.\n\nThis month you've spent **" + formatMoney(monthTotal) +
        "**. Ask me about totals, categories, trends — or log a new expense.",
      chips: [
        "How much did I spend this month?",
        "What's my top category?",
        "Compare this month to last month",
      ],
    };
  }

  function helpReply() {
    return {
      text: "I can help with:\n• **Totals** — \"How much did I spend this month?\"\n• **Categories** — \"What's my top category?\" or \"How much on food?\"\n• **Trends** — \"Compare this month to last month\"\n• **Details** — \"What was my biggest expense?\" or \"Show recent transactions\"\n• **Logging** — \"Add ₹250 food today\"\n• **Advice** — \"How can I save money?\"\n\nI only read the expenses saved in this browser.",
      chips: [
        "How much did I spend this month?",
        "What's my top category?",
        "Add ₹250 food today",
      ],
    };
  }

  function greetingReply(expenses) {
    return {
      text: "Hey! Ready when you are. Ask me about your spending, or tell me to log an expense.",
      chips: expenses.length
        ? ["How much did I spend this month?", "What's my top category?", "Show my recent transactions"]
        : ["What can you do?", "How do I add an expense?", "Add ₹250 food today"],
    };
  }

  function aboutReply() {
    return {
      text: "SmartExpense is a private expense tracker. Everything you add lives in this browser's local storage — there's no server or account required.\n\nI'm the built-in assistant. I can read those local expenses and answer questions about them.",
      chips: ["What can you do?", "How much did I spend this month?"],
    };
  }

  function privacyReply() {
    return {
      text: "Yes — your data stays in this browser. I read the expenses from local storage only. Nothing is uploaded, and I don't call any external service.",
      chips: ["What can you do?", "How much did I spend this month?"],
    };
  }

  function howToAddReply() {
    return {
      text: "You can add an expense in two ways:\n1. Open **Add expense** from the header and fill in the amount, category, and date.\n2. Tell me here, for example: **\"add ₹250 food today\"** or **\"spent ₹1,200 on shopping yesterday\"**.\n\nI'll save it to this browser and refresh your dashboard.",
      chips: ["Add ₹250 food today", "Add ₹1,200 shopping yesterday"],
    };
  }

  function budgetReply() {
    return {
      text: "SmartExpense doesn't track budgets yet — it focuses on what you've actually spent. I can show your totals, category breakdown, and month-over-month trend.",
      chips: ["How much did I spend this month?", "Show my category breakdown"],
    };
  }

  function fallbackReply(expenses) {
    return {
      text: "I'm not sure about that one. I can answer questions about your spending, categories, and trends, or log an expense.\n\nTry: **\"How much did I spend this month?\"** or **\"Add ₹250 food today.\"**",
      chips: expenses.length
        ? ["How much did I spend this month?", "Show my category breakdown", "What can you do?"]
        : ["What can you do?", "How do I add an expense?", "Add ₹250 food today"],
    };
  }

  function totalReply(range, expenses) {
    if (!expenses.length) return noExpensesReply();
    var activeRange = range || allTimeRange();
    var filtered = filterByRange(expenses, activeRange);
    if (!filtered.length) return noSpendingReply(activeRange, expenses);

    var total = sumExpenses(filtered);
    var text = "You spent **" + formatMoney(total) + "** " + activeRange.label +
      " across **" + filtered.length + " transaction" +
      (filtered.length === 1 ? "" : "s") + "**.";

    if (activeRange.scope === "all time") {
      var monthTotal = sumExpenses(filterByRange(expenses, thisMonthRange()));
      text += "\nThis month: **" + formatMoney(monthTotal) + "**.";
    } else {
      text += "\nThat's an average of **" + formatMoney(total / filtered.length) +
        "** per transaction.";
    }

    return {
      text: text,
      chips: ["Show my category breakdown", "Compare this month to last month"],
    };
  }

  function breakdownReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var range = detectTimeframe(text) || allTimeRange();
    var filtered = filterByRange(expenses, range);
    if (!filtered.length) return noSpendingReply(range, expenses);

    var groups = groupByCategory(filtered);
    var total = sumExpenses(filtered);
    var heading = range.scope === "all time" ? "All-time" : capitalize(range.scope);
    var lines = groups.map(function (group) {
      return "• **" + group.name + "** — " + formatMoney(group.value) +
        " (" + formatPercent(group.value, total) + ")";
    });

    var reply = "**" + heading + " breakdown** — " + formatMoney(total) +
      " across " + filtered.length + " transaction" +
      (filtered.length === 1 ? "" : "s") + ":\n" + lines.join("\n");

    if (groups.length > 1) {
      reply += "\n\n**" + groups[0].name + "** is your biggest category.";
    }

    return {
      text: reply,
      chips: ["What's my top category?", "Compare this month to last month"],
    };
  }

  function topCategoryReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var range = detectTimeframe(text);
    var filtered = filterByRange(expenses, range);
    if (!filtered.length) return noSpendingReply(range || allTimeRange(), expenses);

    var groups = groupByCategory(filtered);
    var top = groups[0];
    var total = sumExpenses(filtered);
    var scope = range
      ? range.scope === "all time" ? "of all time" : "for " + range.scope
      : "of all time";

    var reply = "Your top category " + scope + " is **" + top.name + "** at **" +
      formatMoney(top.value) + "** — " + formatPercent(top.value, total) +
      " of " + formatMoney(total) + ".";

    if (groups.length > 1) {
      reply += "\nNext: **" + groups[1].name + "** at " + formatMoney(groups[1].value) + ".";
    }

    return {
      text: reply,
      chips: ["Show my category breakdown", "How much did I spend on " + top.name.toLowerCase() + "?"],
    };
  }

  function biggestReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var range = detectTimeframe(text);
    var filtered = filterByRange(expenses, range);
    if (!filtered.length) return noSpendingReply(range || allTimeRange(), expenses);

    var top = filtered
      .slice()
      .sort(function (a, b) {
        return b.amount - a.amount;
      })[0];
    var total = sumExpenses(filtered);
    var scope = range
      ? range.scope === "all time" ? "of all time" : "for " + range.scope
      : "of all time";

    var reply = "Your biggest expense " + scope + " was **" + formatMoney(top.amount) +
      "** on **" + formatDate(top.date) + "** (" + top.category + ")" +
      (top.description ? " — \"" + top.description + "\"" : "") + ".";
    var spendingLabel = range
      ? range.scope === "all time"
        ? "all-time spending"
        : "spending " + range.label
      : "all-time spending";
    reply += "\nThat's " + formatPercent(top.amount, total) + " of your " +
      spendingLabel + ".";

    return {
      text: reply,
      chips: ["Show my recent transactions", "What's my top category?"],
    };
  }

  function recentReply(expenses) {
    if (!expenses.length) return noExpensesReply();
    var recent = expenses
      .slice()
      .sort(function (a, b) {
        return b.date - a.date || b.index - a.index;
      })
      .slice(0, 5);
    var lines = recent.map(function (expense) {
      var line = "• **" + formatDate(expense.date) + "** — " + expense.category +
        " — " + formatMoney(expense.amount);
      if (expense.description) line += " · " + expense.description;
      return line;
    });

    return {
      text: "Here are your latest transactions:\n" + lines.join("\n"),
      chips: ["What was my biggest expense?", "How much did I spend this month?"],
    };
  }

  function averageReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var range = detectTimeframe(text) || allTimeRange();
    var filtered = filterByRange(expenses, range);
    if (!filtered.length) return noSpendingReply(range, expenses);

    var total = sumExpenses(filtered);
    var top = filtered
      .slice()
      .sort(function (a, b) {
        return b.amount - a.amount;
      })[0];

    return {
      text: "Across **" + filtered.length + " transactions** " + range.label +
        ", you've spent **" + formatMoney(total) + "** — an average of **" +
        formatMoney(total / filtered.length) + "** per transaction.\nYour largest was **" +
        formatMoney(top.amount) + "** on " + formatDate(top.date) + ".",
      chips: ["What's my top category?", "Compare this month to last month"],
    };
  }

  function countReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var range = detectTimeframe(text) || allTimeRange();
    var filtered = filterByRange(expenses, range);
    if (!filtered.length) return noSpendingReply(range, expenses);

    var reply = "You've recorded **" + filtered.length + " expense" +
      (filtered.length === 1 ? "" : "s") + "** " + range.label + ".";
    if (range.scope !== "all time") {
      reply += "\nAll time: **" + expenses.length + " expenses** totalling **" +
        formatMoney(sumExpenses(expenses)) + "**.";
    } else {
      reply += "\nThis month: **" +
        filterByRange(expenses, thisMonthRange()).length + " expenses**.";
    }

    return {
      text: reply,
      chips: ["How much did I spend this month?", "Show my recent transactions"],
    };
  }

  function adviceReply(expenses) {
    if (!expenses.length) {
      return {
        text: "Add a few expenses first and I'll look for patterns. Once there's data, I can point out your biggest category and where a small cut would help most.",
        chips: ["Add ₹250 food today", "What can you do?"],
      };
    }

    var monthExpenses = filterByRange(expenses, thisMonthRange());
    var scope = monthExpenses.length ? "this month" : "all time";
    var active = monthExpenses.length ? monthExpenses : expenses;
    var groups = groupByCategory(active);
    var total = sumExpenses(active);
    var top = groups[0];
    var saving = Math.round(top.value * 10) / 100;

    var reply = "A quick observation: **" + top.name + "** is **" +
      formatPercent(top.value, total) + "** of your " +
      (scope === "this month" ? "spending this month" : "all-time spending") +
      " (" + formatMoney(top.value) + ").\nCutting it by 10% would free up about **" +
      formatMoney(saving) + "**.";

    if (active.length < 3) {
      reply += "\nLog a few more expenses and I can spot stronger patterns.";
    }

    return {
      text: reply,
      chips: ["Show my category breakdown", "Compare this month to last month"],
    };
  }

  function categoryReply(categories, range, expenses) {
    if (!expenses.length) return noExpensesReply();
    var activeRange = range || allTimeRange();
    var filtered = filterByRange(expenses, activeRange).filter(function (expense) {
      return categories.indexOf(expense.category) !== -1;
    });

    if (!filtered.length) {
      var top = groupByCategory(filterByRange(expenses, activeRange))[0];
      var reply = "No **" + categories.join(" or ") + "** expenses recorded " +
        activeRange.label + ".";
      if (top) {
        reply += "\nYour top category is **" + top.name + "** at " + formatMoney(top.value) + ".";
      }
      return {
        text: reply,
        chips: ["Show my category breakdown", "What's my top category?"],
      };
    }

    var total = sumExpenses(filtered);
    var label = categories.length === 1
      ? categories[0]
      : categories.join(" and ");

    if (categories.length > 1) {
      var groups = groupByCategory(filtered);
      var lines = groups.map(function (group) {
        return "• **" + group.name + "** — " + formatMoney(group.value) +
          " (" + formatPercent(group.value, total) + ")";
      });
      return {
        text: "You spent **" + formatMoney(total) + "** on **" +
          categories.join("** and **") + "** " + activeRange.label +
          " across **" + filtered.length + " transaction" +
          (filtered.length === 1 ? "" : "s") + "**:\n" + lines.join("\n"),
        chips: ["Show my category breakdown", "Compare this month to last month"],
      };
    }

    var category = categories[0];
    var allTimeCategory = sumExpenses(expenses.filter(function (expense) {
      return expense.category === category;
    }));
    var text = "You spent **" + formatMoney(total) + " on " + category + "** " +
      activeRange.label + " across **" + filtered.length + " transaction" +
      (filtered.length === 1 ? "" : "s") + "**.";

    if (activeRange.scope !== "this month") {
      var monthTotal = sumExpenses(
        filterByRange(expenses, thisMonthRange()).filter(function (expense) {
          return expense.category === category;
        })
      );
      if (monthTotal) text += "\nThis month: **" + formatMoney(monthTotal) + "**.";
    }

    var allTimeTotal = sumExpenses(expenses);
    if (allTimeTotal) {
      text += "\nThat's " + formatPercent(allTimeCategory, allTimeTotal) +
        " of your all-time spending.";
    }

    return {
      text: text,
      chips: ["What's my top category?", "Show my recent transactions"],
    };
  }

  function comparisonPeriods(text) {
    if (/\bweek\b/.test(text)) {
      return {
        current: thisWeekRange(),
        previous: lastWeekRange(),
        currentLabel: "This week",
        previousLabel: "last week",
      };
    }
    if (/\byear\b/.test(text)) {
      return {
        current: thisYearRange(),
        previous: lastYearRange(),
        currentLabel: "This year",
        previousLabel: "last year",
      };
    }
    if (/\btoday\b|\byesterday\b/.test(text)) {
      return {
        current: todayRange(),
        previous: yesterdayRange(),
        currentLabel: "Today",
        previousLabel: "yesterday",
      };
    }
    return {
      current: thisMonthRange(),
      previous: lastMonthRange(),
      currentLabel: "This month",
      previousLabel: "last month",
    };
  }

  function comparisonReply(text, expenses) {
    if (!expenses.length) return noExpensesReply();
    var categories = detectCategories(text);
    var range = detectTimeframe(text);

    if (categories.length >= 2) {
      var activeRange = range || allTimeRange();
      var groups = categories.map(function (name) {
        var list = filterByRange(expenses, activeRange).filter(function (expense) {
          return expense.category === name;
        });
        return { name: name, total: sumExpenses(list), count: list.length };
      });
      var lines = groups.map(function (group) {
        return "**" + group.name + ":** " + formatMoney(group.total) +
          " across " + group.count + " transaction" + (group.count === 1 ? "" : "s");
      });
      var sorted = groups.slice().sort(function (a, b) {
        return b.total - a.total;
      });
      var diff = sorted[0].total - sorted[1].total;
      var reply = lines.join("\n");
      if (diff > 0) {
        reply += "\n\n**" + sorted[0].name + "** is " + formatMoney(diff) +
          " higher than **" + sorted[1].name + "**.";
      } else if (diff === 0) {
        reply += "\n\nThey're level.";
      }
      return {
        text: reply,
        chips: ["Show my category breakdown", "How much did I spend this month?"],
      };
    }

    var periods = comparisonPeriods(text);
    var current = filterByRange(expenses, periods.current);
    var previous = filterByRange(expenses, periods.previous);
    var category = categories.length === 1 ? categories[0] : null;

    if (category) {
      current = current.filter(function (expense) {
        return expense.category === category;
      });
      previous = previous.filter(function (expense) {
        return expense.category === category;
      });
    }

    var currentTotal = sumExpenses(current);
    var previousTotal = sumExpenses(previous);
    var subject = category ? "**" + category + "**" : "**Total**";
    var reply =
      subject + " " + periods.currentLabel.toLowerCase() + ": **" + formatMoney(currentTotal) +
      "** across " + current.length + " transaction" + (current.length === 1 ? "" : "s") + "\n" +
      subject + " " + periods.previousLabel + ": **" + formatMoney(previousTotal) +
      "** across " + previous.length + " transaction" + (previous.length === 1 ? "" : "s");

    if (!currentTotal && !previousTotal) {
      return {
        text: "No spending recorded " + periods.currentLabel.toLowerCase() + " or " +
          periods.previousLabel + ".",
        chips: ["Show my recent transactions", "How much did I spend this month?"],
      };
    }

    if (!previousTotal) {
      reply += "\n\nThere's no " + periods.previousLabel +
        " spending to compare against.";
    } else {
      var change = ((currentTotal - previousTotal) / previousTotal) * 100;
      var rounded = Math.round(Math.abs(change));
      if (rounded === 0) {
        reply += "\n\nSpending is **level** with " + periods.previousLabel + ".";
      } else if (change > 0) {
        reply += "\n\nYou're spending **" + formatMoney(currentTotal - previousTotal) +
          " more** than " + periods.previousLabel + " (" + rounded + "%).";
      } else {
        reply += "\n\nYou're spending **" + formatMoney(previousTotal - currentTotal) +
          " less** than " + periods.previousLabel + " (" + rounded + "% lower).";
      }
    }

    return {
      text: reply,
      chips: ["Show my category breakdown", "What's my top category?"],
    };
  }

  function maybeAddExpense(text, expenses) {
    var addIntent =
      /^(?:add|log|record|spent|paid|bought)\b/.test(text) ||
      /^(?:i\s+)?(?:spent|paid|bought)\b/.test(text) ||
      (/^(?:can|could|please|would)\b/.test(text) && /\b(?:add|log|record)\b/.test(text));

    if (!addIntent) return null;
    if (/^(?:how|what|where|when|why|which)\b/.test(text)) return null;

    var amount = parseAmount(text);
    if (!amount) {
      return {
        text: "I can log that for you. How much did you spend?\nTry: **\"add ₹250 food today\"**.",
        chips: ["Add ₹250 food today", "Add ₹1,000 shopping yesterday"],
      };
    }

    var categories = detectCategories(text);
    var category = categories.length ? categories[0] : null;
    var date = parseAddDate(text);
    var phrase = datePhrase(date);
    var amountText = "₹" + formatPlainAmount(amount);

    if (!category) {
      var categoryNames = ["Food", "Travel", "Shopping", "Utilities", "Other"];
      return {
        text: "Got it — **" + amountText + "** on **" + formatDate(date) +
          "**. Which category should I use?",
        chips: categoryNames.map(function (name) {
          return "add " + amountText + " " + name.toLowerCase() + " " + phrase;
        }),
      };
    }

    var entry = {
      amount: Math.round(amount * 100) / 100,
      category: category,
      date: toISODate(date),
    };

    if (!saveExpense(entry)) {
      return {
        text: "I couldn't save that expense. Check that this browser allows local storage, then try again.",
        chips: ["What can you do?"],
      };
    }

    try {
      window.dispatchEvent(new CustomEvent("expenses:changed", { detail: { expense: entry } }));
    } catch (error) {
      /* The save still succeeded. */
    }

    var count = expenses.length + 1;
    var dashboardNote = document.getElementById("totalSpent")
      ? " Your dashboard is updated."
      : " Open the dashboard to see it.";
    return {
      text: "Added **" + formatMoney(entry.amount) + "** to **" + category + "** on **" +
        formatDate(date) + "**.\n\nYou now have " + count + " expense" +
        (count === 1 ? "" : "s") + " saved in this browser." + dashboardNote,
      chips: ["Show my spending this month", "What's my top category?"],
    };
  }

  function answer(rawText) {
    var text = normalize(rawText);
    var expenses = loadExpenses();

    if (/^(hi|hello|hey|hiya|yo|good (morning|afternoon|evening))[!. ]*$/.test(text)) {
      return greetingReply(expenses);
    }
    if (/\b(thank you|thanks|thx)\b/.test(text)) {
      return {
        text: "You're welcome. Ask me anytime — I'm right here.",
        chips: ["How much did I spend this month?", "What's my top category?"],
      };
    }
    if (/\b(what can you do|help|commands|how do you work|what do you do)\b/.test(text)) {
      return helpReply();
    }
    if (/\b(what is smartexpense|about smartexpense|how does smartexpense work)\b/.test(text)) {
      return aboutReply();
    }
    if (/\b(privacy|is my data|data safe|send.*server|stored)\b/.test(text)) {
      return privacyReply();
    }
    if (/\b(how (do|can) i add|add an expense|log an expense|record an expense)\b/.test(text)) {
      return howToAddReply();
    }
    if (/\bbudget\b/.test(text)) {
      return budgetReply();
    }
    if (/\b(save|saving|advice|tips|reduce)\b/.test(text) && !/\b(how much|total|spent)\b/.test(text)) {
      return adviceReply(expenses);
    }

    var addReply = maybeAddExpense(text, expenses);
    if (addReply) return addReply;

    if (/\b(compare|versus|vs\.?|difference)\b/.test(text)) {
      return comparisonReply(text, expenses);
    }
    if (/\b(breakdown|by category|categories|where did my money go|where.*money go)\b/.test(text)) {
      return breakdownReply(text, expenses);
    }
    if (/\b(top|biggest|largest|main)\s+(category|spending)\b/.test(text)) {
      return topCategoryReply(text, expenses);
    }
    if (/\b(biggest|largest|most expensive|highest)\b/.test(text)) {
      return biggestReply(text, expenses);
    }
    if (/\b(recent|latest|last few|last transactions|show.*transactions)\b/.test(text)) {
      return recentReply(expenses);
    }
    if (/\b(average|avg|per transaction)\b/.test(text)) {
      return averageReply(text, expenses);
    }
    if (/\b(how many|count|number of)\b/.test(text)) {
      return countReply(text, expenses);
    }
    if (/\b(what did i buy|what did i spend on|purchases)\b/.test(text)) {
      return recentReply(expenses);
    }

    var categories = detectCategories(text);
    var range = detectTimeframe(text);

    if (categories.length) {
      return categoryReply(categories, range, expenses);
    }
    if (range) {
      return totalReply(range, expenses);
    }
    if (/\b(spend|spent|spending|total|expense|expenses|cost)\b/.test(text)) {
      return totalReply(null, expenses);
    }

    return fallbackReply(expenses);
  }

  function injectSprite() {
    var holder = document.createElement("div");
    holder.innerHTML =
      '<svg class="svg-sprite" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
        '<symbol id="i-chat-bubble" viewBox="0 0 24 24">' +
          '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-2.5 2V11.5A8.5 8.5 0 0 1 11 3h1.5A8.5 8.5 0 0 1 21 11.5z" />' +
          '<path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" />' +
        '</symbol>' +
        '<symbol id="i-chat-spark" viewBox="0 0 24 24">' +
          '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />' +
          '<path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" />' +
        '</symbol>' +
        '<symbol id="i-chat-send" viewBox="0 0 24 24">' +
          '<path d="M22 2L11 13" />' +
          '<path d="M22 2l-7 20-4-9-9-4 20-7z" />' +
        '</symbol>' +
        '<symbol id="i-chat-reset" viewBox="0 0 24 24">' +
          '<path d="M20 11a8 8 0 1 0-2.3 5.7" />' +
          '<path d="M20 4v7h-7" />' +
        '</symbol>' +
        '<symbol id="i-chat-close" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></symbol>' +
        '<symbol id="i-chat-lock" viewBox="0 0 24 24">' +
          '<rect x="4" y="11" width="16" height="10" rx="2" />' +
          '<path d="M8 11V7a4 4 0 0 1 8 0v4" />' +
        '</symbol>' +
      '</svg>';
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
  }

  function iconMarkup(id) {
    return '<svg class="icon" aria-hidden="true"><use href="#' + id + '"></use></svg>';
  }

  if (document.getElementById("chatbotLauncher")) return;

  injectSprite();

  var widget = document.createElement("div");
  widget.className = "chatbot";
  widget.innerHTML =
    '<section class="chatbot-panel" id="chatbotPanel" role="dialog" aria-label="SmartExpense assistant" aria-hidden="true" tabindex="-1">' +
      '<header class="chatbot-head">' +
        '<span class="chatbot-avatar" aria-hidden="true">' + iconMarkup("i-chat-spark") + '</span>' +
        '<div class="chatbot-title">' +
          '<strong>SmartExpense Assistant</strong>' +
          '<span><i class="chatbot-status-dot" aria-hidden="true"></i>Private · reads local data</span>' +
        '</div>' +
        '<button class="chatbot-icon-btn" id="chatbotReset" type="button" aria-label="Start a new conversation" title="New conversation">' +
          iconMarkup("i-chat-reset") +
        '</button>' +
        '<button class="chatbot-icon-btn" id="chatbotClose" type="button" aria-label="Close assistant">' +
          iconMarkup("i-chat-close") +
        '</button>' +
      '</header>' +
      '<div class="chatbot-log" id="chatbotLog" role="log" aria-live="off" aria-label="Conversation">' +
        '<div class="chatbot-typing" id="chatbotTyping" hidden>' +
          '<span class="chatbot-msg-avatar" aria-hidden="true">' + iconMarkup("i-chat-spark") + '</span>' +
          '<div class="chatbot-bubble chatbot-typing-bubble">' +
            '<span class="chatbot-dot" aria-hidden="true"></span>' +
            '<span class="chatbot-dot" aria-hidden="true"></span>' +
            '<span class="chatbot-dot" aria-hidden="true"></span>' +
            '<span class="visually-hidden">Assistant is typing…</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<form class="chatbot-form" id="chatbotForm">' +
        '<label class="visually-hidden" for="chatbotInput">Message the assistant</label>' +
        '<input class="chatbot-input" id="chatbotInput" type="text" maxlength="500" autocomplete="off" placeholder="Ask about your spending…" />' +
        '<button class="chatbot-send" id="chatbotSend" type="submit" aria-label="Send message">' +
          iconMarkup("i-chat-send") +
        '</button>' +
      '</form>' +
      '<p class="chatbot-foot">' + iconMarkup("i-chat-lock") + 'Answers use expenses saved in this browser.</p>' +
    '</section>' +
    '<button class="chatbot-launcher" id="chatbotLauncher" type="button" aria-label="Open SmartExpense assistant" aria-expanded="false" aria-controls="chatbotPanel">' +
      '<span class="chatbot-launcher-icon">' + iconMarkup("i-chat-bubble") + '</span>' +
      '<span class="chatbot-launcher-label">Ask assistant</span>' +
    '</button>';

  document.body.appendChild(widget);

  var panel = document.getElementById("chatbotPanel");
  var launcher = document.getElementById("chatbotLauncher");
  var closeButton = document.getElementById("chatbotClose");
  var resetButton = document.getElementById("chatbotReset");
  var form = document.getElementById("chatbotForm");
  var input = document.getElementById("chatbotInput");
  var log = document.getElementById("chatbotLog");
  var typing = document.getElementById("chatbotTyping");

  var history = [];
  var queued = [];
  var thinking = false;
  var replyTimer = null;
  var isOpen = false;
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function saveHistory() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (error) {
      /* In-memory history still works for this visit. */
    }
  }

  function scrollLog() {
    window.requestAnimationFrame(function () {
      log.scrollTop = log.scrollHeight;
    });
  }

  function renderMessage(role, text, chips) {
    var message = document.createElement("div");
    message.className = "chatbot-msg chatbot-msg--" + role;

    if (role === "assistant") {
      var avatar = document.createElement("span");
      avatar.className = "chatbot-msg-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.innerHTML = iconMarkup("i-chat-spark");
      message.appendChild(avatar);
    }

    var body = document.createElement("div");
    body.className = "chatbot-msg-body";

    var bubble = document.createElement("div");
    bubble.className = "chatbot-bubble";
    bubble.innerHTML = formatMessage(text);
    body.appendChild(bubble);

    if (chips && chips.length) {
      var suggestions = document.createElement("div");
      suggestions.className = "chatbot-suggestions";
      chips.forEach(function (chip) {
        if (typeof chip !== "string" || !chip.trim()) return;
        var button = document.createElement("button");
        button.type = "button";
        button.className = "chatbot-chip";
        button.textContent = chip;
        button.addEventListener("click", function () {
          sendMessage(chip);
        });
        suggestions.appendChild(button);
      });
      if (suggestions.children.length) body.appendChild(suggestions);
    }

    message.appendChild(body);
    log.insertBefore(message, typing);
    scrollLog();
  }

  function pushMessage(role, text, chips) {
    renderMessage(role, text, chips);
    history.push({ role: role, text: text, chips: chips || [] });
    if (history.length > MAX_MESSAGES) history = history.slice(-MAX_MESSAGES);
    saveHistory();
  }

  function clearMessages() {
    Array.prototype.slice.call(log.children).forEach(function (child) {
      if (child !== typing) log.removeChild(child);
    });
  }

  function showWelcome() {
    var welcome = welcomeReply(loadExpenses());
    renderMessage("assistant", welcome.text, welcome.chips);
  }

  function resetConversation() {
    if (replyTimer) {
      window.clearTimeout(replyTimer);
      replyTimer = null;
    }
    thinking = false;
    typing.hidden = true;
    history = [];
    queued = [];
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* Nothing else to clear. */
    }
    clearMessages();
    showWelcome();
    input.focus();
  }

  function respond(text, chips) {
    thinking = true;
    typing.hidden = false;
    scrollLog();

    var delay = reducedMotion ? 120 : Math.min(900, 380 + text.length * 3);
    replyTimer = window.setTimeout(function () {
      replyTimer = null;
      typing.hidden = true;
      thinking = false;
      pushMessage("assistant", text, chips);

      if (queued.length) {
        var next = queued.shift();
        replyTimer = window.setTimeout(function () {
          replyTimer = null;
          sendMessage(next);
        }, 180);
      }
    }, delay);
  }

  function sendMessage(rawText) {
    var text = String(rawText || "").replace(/\s+/g, " ").trim();
    if (!text) return;
    input.value = "";
    if (thinking) {
      if (queued.length < 5) queued.push(text);
      return;
    }
    pushMessage("user", text, []);
    var reply;
    try {
      reply = answer(text);
    } catch (error) {
      reply = {
        text: "Sorry — I hit a snag answering that. Try rephrasing it, or ask \"What can you do?\".",
        chips: ["What can you do?", "How much did I spend this month?"],
      };
    }
    respond(reply.text, reply.chips);
  }

  function setPanelInert(value) {
    if ("inert" in panel) panel.inert = value;
    if (value) panel.setAttribute("inert", "");
    else panel.removeAttribute("inert");
  }

  function openPanel() {
    if (isOpen) return;
    isOpen = true;
    setPanelInert(false);
    panel.removeAttribute("aria-hidden");
    widget.classList.add("is-open");
    launcher.setAttribute("aria-expanded", "true");
    launcher.setAttribute("aria-label", "Close SmartExpense assistant");
    log.setAttribute("aria-live", "polite");
    scrollLog();

    window.setTimeout(function () {
      if (!isOpen) return;
      if (window.matchMedia("(max-width: 560px)").matches) panel.focus();
      else input.focus();
    }, 80);
  }

  function closePanel() {
    if (!isOpen) return;
    isOpen = false;
    widget.classList.remove("is-open");
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-label", "Open SmartExpense assistant");
    panel.setAttribute("aria-hidden", "true");
    log.setAttribute("aria-live", "off");
    setPanelInert(true);
    launcher.focus();
  }

  function loadHistory() {
    var stored = null;
    try {
      stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    } catch (error) {
      stored = null;
    }

    if (Array.isArray(stored)) {
      history = stored
        .filter(function (message) {
          return (
            message &&
            (message.role === "user" || message.role === "assistant") &&
            typeof message.text === "string"
          );
        })
        .slice(-MAX_MESSAGES);
    }

    if (history.length) {
      showWelcome();
      history.forEach(function (message) {
        renderMessage(
          message.role,
          message.text,
          Array.isArray(message.chips) ? message.chips : []
        );
      });
    } else {
      showWelcome();
    }
  }

  setPanelInert(true);
  loadHistory();

  launcher.addEventListener("click", function () {
    if (isOpen) closePanel();
    else openPanel();
  });

  closeButton.addEventListener("click", closePanel);
  resetButton.addEventListener("click", resetConversation);

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    sendMessage(input.value);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen) {
      closePanel();
    }
  });
})();
