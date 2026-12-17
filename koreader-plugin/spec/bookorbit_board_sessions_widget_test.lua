-- Proves what the Recent sessions widget draws: the newest sessions first,
-- each with its time, book, device and length, only as many rows as the tile
-- has room for, and a hint when nothing has synced yet.

package.path = "koreader-plugin/bookorbit.koplugin/?.lua;" .. package.path

package.loaded["gettext"] = function(value) return value end
package.loaded["datetime"] = {}
package.loaded["ffi/util"] = {
    template = function(value, replacement) return (value:gsub("%%1", tostring(replacement))) end,
}
package.loaded["bookorbit_board_store"] = {}
package.loaded["bookorbit_board_data"] = {
    formatShortDuration = function(min) return min .. "m" end,
}
package.loaded["bookorbit_board_metrics"] = {
    INK = {}, px = function(value) return value end,
    lh1 = function(value) return value end, lh = function(value) return value end,
}

-- Text is 6 wide per character, so columns sized from their labels can be
-- checked; pick takes the first layout that reports no problem, like the board.
local function node(value, children, o)
    local w = type(value) == "string" and #value * 6 or 10
    return { text = value, o = o, children = children, getSize = function() return { w = w, h = 10 } end }
end
local problems = 0
package.loaded["bookorbit_board_ui"] = {
    text = function(value, o) return node(value, nil, o) end,
    problem = function() problems = problems + 1 end,
    icon = function() return node() end,
    vstack = function(_, children) return node(nil, children) end,
    hstack = function(_, children) return node(nil, children) end,
    spread = function(_, left, right) return node(nil, { left, right }) end,
    flex = function() return node() end,
    space = function() return node() end,
    fitTitle = function() return { s = 13, lines = 1 } end,
    pick = function(variants)
        for index = 1, #variants - 1 do
            problems = 0
            local built = variants[index]()
            if problems == 0 then return built end
        end
        return variants[#variants]()
    end,
}

local Widgets = require("bookorbit_board_widgets")

local widths = {}
local function texts(sessions, h, w)
    local result = {}
    widths = {}
    local function visit(widget)
        if widget.text then
            table.insert(result, widget.text)
            widths[widget.text] = widget.o and widget.o.w
        end
        for _, child in ipairs(widget.children or {}) do visit(child) end
    end
    visit(Widgets.W.sessions({ d = { sessions = sessions } }, w or 300, h or 150))
    return result
end

local function has(list, value)
    for _, v in ipairs(list) do
        if v == value then return true end
    end
    return false
end

local sessions = {}
for i = 1, 8 do
    table.insert(sessions, { title = "Book " .. i, when = "day " .. i, minutes = i * 10, source = "KOReader" })
end

sessions[2].source = nil
local drawn = texts(sessions)
assert(has(drawn, "Recent sessions"), "the widget has its title")
assert(has(drawn, "Book 1") and has(drawn, "KOReader") and has(drawn, "day 1") and has(drawn, "10m"), "a row shows when, the book and device, and how long")
assert(has(drawn, "Book 2"), "a session from an unknown device shows the book alone")
-- 150 high: 12 padding each side, a 13 title and 8 below it leave 105 for
-- rows of 13 with 6 between them, so five rows fit and the sixth does not.
assert(has(drawn, "Book 5"), "the fifth row fits")
assert(not has(drawn, "Book 6"), "rows past the tile's room are left off")
assert(drawn[2] == "day 1", "the newest session comes first")

local short = texts(sessions, 60)
assert(has(short, "Book 1") and not has(short, "Book 2"), "a tile with room for one row keeps the newest")

-- 75 high leaves 30 for rows: one at 13 with a 6 gap, but two at 12 with a 4 gap.
local medium = texts(sessions, 75)
assert(has(medium, "Book 2") and not has(medium, "Book 3"), "a tile that shows one row at full size uses smaller type to show two")
assert(has(medium, "KOReader"), "smaller type keeps the device when it fits")

-- Only the rows shown size the columns: a long label further down the list
-- does not take room from the titles above it.
local long_when = {}
for i = 1, 3 do table.insert(long_when, { title = "Book " .. i, when = "day " .. i, minutes = 10, source = "KOReader" }) end
long_when[3].when = string.rep("x", 30)
texts(long_when, 75, 150)
assert(widths["Book 1"] and widths["Book 1"] >= 40, "a label in a hidden row does not squeeze the titles shown")

-- 150 wide leaves 126: the times, lengths and device take so much that the
-- title would get less than a third, so the device goes first.
local narrow = texts(sessions, 150, 150)
assert(has(narrow, "Book 1") and not has(narrow, "KOReader"), "a narrow tile drops the device before squeezing the title")
assert(has(texts(sessions), "KOReader"), "a wide tile keeps the device")

local empty = texts({})
assert(has(empty, "Your sessions from every device appear here once they sync."), "an empty widget explains what will appear")

print("bookorbit_board_sessions_widget_test.lua: ok")
