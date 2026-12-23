package ai

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"mine-todo/internal/store"
)

const (
	maxContextRunes    = 36000
	maxDetailSnippet   = 280
	maxWorkLogsPerTodo = 8
)

// ContextOptions controls what local todo metadata is injected into the AI system prompt.
type ContextOptions struct {
	Language        string
	IncludeSubitems bool
	IncludeWorkLogs bool
	CustomPrompt    string
	Now             time.Time
}

// BuildSystemPrompt constructs a grounded system prompt from the user's local groups and todos.
func BuildSystemPrompt(groups []store.Group, todos []store.Todo, opts ContextOptions) string {
	now := opts.Now
	if now.IsZero() {
		now = time.Now()
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	weekStart, weekEnd := currentWeekRange(today)
	isEnglish := strings.EqualFold(strings.TrimSpace(opts.Language), "en-US")

	groupNames := make(map[string]string, len(groups))
	for _, g := range groups {
		if !g.IsTrashed {
			groupNames[g.ID] = strings.TrimSpace(g.Name)
		}
	}

	activeTodos := make([]store.Todo, 0, len(todos))
	for _, todo := range todos {
		if todo.IsTrashed {
			continue
		}
		if todo.IsArchived && todo.UpdatedAt.Before(today.AddDate(0, 0, -14)) {
			continue
		}
		activeTodos = append(activeTodos, todo)
	}

	// Prioritize incomplete todos first, then most recently updated so summaries capture recent completions.
	sort.SliceStable(activeTodos, func(i, j int) bool {
		if activeTodos[i].IsCompleted != activeTodos[j].IsCompleted {
			return !activeTodos[i].IsCompleted
		}
		return activeTodos[i].UpdatedAt.After(activeTodos[j].UpdatedAt)
	})

	var incompleteCount, completedCount, dueTodayCount, overdueCount int
	todayKey := today.Format("2006-01-02")
	for _, todo := range activeTodos {
		if todo.IsCompleted {
			completedCount++
			continue
		}
		incompleteCount++
		dueKey := normalizeDateKey(todo.DueDate)
		if dueKey == todayKey {
			dueTodayCount++
		} else if dueKey != "" && dueKey < todayKey {
			overdueCount++
		}
	}

	var b strings.Builder
	if isEnglish {
		b.WriteString("You are the local AI assistant inside Mine ToDo. Answer using only the user's actual todos, subtasks, and work logs below. Never fabricate tasks or dates. Format responses cleanly with Markdown.\n\n")
		fmt.Fprintf(&b, "Current time: %s (%s)\n", now.Format("2006-01-02 15:04"), now.Weekday().String())
		fmt.Fprintf(&b, "Current week (Mon-Sun): %s to %s\n", weekStart.Format("2006-01-02"), weekEnd.Format("2006-01-02"))
		fmt.Fprintf(&b, "Summary: %d active, %d completed, %d due today, %d overdue.\n", incompleteCount, completedCount, dueTodayCount, overdueCount)
	} else {
		b.WriteString("你是 Mine ToDo 桌面待办应用内置的本地 AI 助手。请严格基于下方提供的真实待办、子待办和工作记录回答用户问题，不要编造不存在的任务或进展；使用清晰简洁的 Markdown 排版回答。\n\n")
		fmt.Fprintf(&b, "当前时间：%s（%s）\n", now.Format("2006-01-02 15:04"), zhWeekday(now.Weekday()))
		fmt.Fprintf(&b, "本周范围（周一至周日）：%s ~ %s\n", weekStart.Format("2006-01-02"), weekEnd.Format("2006-01-02"))
		fmt.Fprintf(&b, "待办概览：共 %d 项（未完成 %d 项，已完成 %d 项，今日到期 %d 项，已逾期 %d 项）。\n", len(activeTodos), incompleteCount, completedCount, dueTodayCount, overdueCount)
	}

	if prompt := strings.TrimSpace(opts.CustomPrompt); prompt != "" {
		if isEnglish {
			b.WriteString("\nUser custom instructions:\n")
		} else {
			b.WriteString("\n用户自定义偏好要求：\n")
		}
		b.WriteString(prompt)
		b.WriteString("\n")
	}

	if len(activeTodos) == 0 {
		if isEnglish {
			b.WriteString("\nThe user currently has no todos.\n")
		} else {
			b.WriteString("\n当前待办列表为空。\n")
		}
		return b.String()
	}

	if isEnglish {
		b.WriteString("\n--- Local Todos Data ---\n")
	} else {
		b.WriteString("\n--- 本地待办数据 ---\n")
	}

	included := 0
	for _, todo := range activeTodos {
		entry := formatTodoForContext(todo, groupNames[todo.GroupID], todayKey, isEnglish, opts.IncludeSubitems, opts.IncludeWorkLogs)
		if b.Len()+len(entry) > maxContextRunes {
			remaining := len(activeTodos) - included
			if isEnglish {
				fmt.Fprintf(&b, "\n... (%d additional older todos omitted to fit context window)\n", remaining)
			} else {
				fmt.Fprintf(&b, "\n...（其余 %d 项较早待办已省略以控制上下文长度）\n", remaining)
			}
			break
		}
		b.WriteString(entry)
		included++
	}

	return b.String()
}

func formatTodoForContext(todo store.Todo, groupName, todayKey string, isEnglish, includeSubitems, includeWorkLogs bool) string {
	var sb strings.Builder
	title := strings.TrimSpace(todo.Title)
	if title == "" {
		if isEnglish {
			title = "Untitled Todo"
		} else {
			title = "未命名待办"
		}
	}
	if groupName == "" {
		if isEnglish {
			groupName = "Default Group"
		} else {
			groupName = "默认分组"
		}
	}

	status := "未完成"
	if todo.IsCompleted {
		status = "已完成"
	}
	if isEnglish {
		status = "Pending"
		if todo.IsCompleted {
			status = "Completed"
		}
	}

	progress := effectiveTodoProgress(todo)
	priorityLabel := formatPriorityLabel(todo.Priority, isEnglish)
	dueKey := normalizeDateKey(todo.DueDate)
	dueTag := ""
	if dueKey != "" {
		if !todo.IsCompleted && dueKey < todayKey {
			if isEnglish {
				dueTag = fmt.Sprintf("due:%s [OVERDUE]", dueKey)
			} else {
				dueTag = fmt.Sprintf("截止:%s [已逾期]", dueKey)
			}
		} else if dueKey == todayKey {
			if isEnglish {
				dueTag = fmt.Sprintf("due:%s [TODAY]", dueKey)
			} else {
				dueTag = fmt.Sprintf("截止:%s [今天]", dueKey)
			}
		} else {
			if isEnglish {
				dueTag = fmt.Sprintf("due:%s", dueKey)
			} else {
				dueTag = fmt.Sprintf("截止:%s", dueKey)
			}
		}
	}

	metaParts := []string{
		groupName,
		status,
		fmt.Sprintf("%d%%", progress),
		priorityLabel,
	}
	if dueTag != "" {
		metaParts = append(metaParts, dueTag)
	}
	if rem := strings.TrimSpace(todo.ReminderAt); rem != "" {
		if isEnglish {
			metaParts = append(metaParts, "reminder:"+rem)
		} else {
			metaParts = append(metaParts, "提醒:"+rem)
		}
	}
	if len(todo.Tags) > 0 {
		metaParts = append(metaParts, "#"+strings.Join(todo.Tags, " #"))
	}
	if !todo.UpdatedAt.IsZero() {
		if isEnglish {
			metaParts = append(metaParts, "updated:"+todo.UpdatedAt.Local().Format("2006-01-02"))
		} else {
			metaParts = append(metaParts, "更新:"+todo.UpdatedAt.Local().Format("2006-01-02"))
		}
	}

	fmt.Fprintf(&sb, "\n### %s (%s)\n", title, strings.Join(metaParts, " | "))

	if summary := strings.TrimSpace(todo.Summary); summary != "" {
		if isEnglish {
			fmt.Fprintf(&sb, "- Summary: %s\n", truncateRunes(summary, maxDetailSnippet))
		} else {
			fmt.Fprintf(&sb, "- 备注：%s\n", truncateRunes(summary, maxDetailSnippet))
		}
	}
	if detail := strings.TrimSpace(todo.DetailMarkdown); detail != "" {
		singleLine := strings.Join(strings.Fields(detail), " ")
		if isEnglish {
			fmt.Fprintf(&sb, "- Details: %s\n", truncateRunes(singleLine, maxDetailSnippet))
		} else {
			fmt.Fprintf(&sb, "- 说明：%s\n", truncateRunes(singleLine, maxDetailSnippet))
		}
	}

	if includeSubitems && len(todo.Subitems) > 0 {
		if isEnglish {
			sb.WriteString("- Subtasks:\n")
		} else {
			sb.WriteString("- 子待办：\n")
		}
		for _, sub := range todo.Subitems {
			check := " "
			subProgress := sub.Progress
			if sub.IsCompleted {
				check = "x"
				subProgress = 100
			}
			fmt.Fprintf(&sb, "  - [%s] %s (%d%%)\n", check, strings.TrimSpace(sub.Content), subProgress)
		}
	}

	if includeWorkLogs && len(todo.WorkLogs) > 0 {
		if isEnglish {
			sb.WriteString("- Recent work logs:\n")
		} else {
			sb.WriteString("- 工作记录：\n")
		}
		limit := min(len(todo.WorkLogs), maxWorkLogsPerTodo)
		for i := 0; i < limit; i++ {
			log := todo.WorkLogs[i]
			ts := log.CreatedAt.Local().Format("2006-01-02 15:04")
			target := ""
			if strings.TrimSpace(log.SubitemTitle) != "" {
				if isEnglish {
					target = fmt.Sprintf("[Subtask: %s] ", strings.TrimSpace(log.SubitemTitle))
				} else {
					target = fmt.Sprintf("[子待办: %s] ", strings.TrimSpace(log.SubitemTitle))
				}
			}
			progressPart := ""
			if log.ProgressAfter != nil {
				if log.ProgressBefore != nil {
					progressPart = fmt.Sprintf(" (%d%% -> %d%%)", *log.ProgressBefore, *log.ProgressAfter)
				} else {
					progressPart = fmt.Sprintf(" (%d%%)", *log.ProgressAfter)
				}
			}
			textParts := make([]string, 0, 2)
			if c := strings.TrimSpace(log.Content); c != "" {
				textParts = append(textParts, truncateRunes(c, 160))
			}
			if r := strings.TrimSpace(log.Remark); r != "" {
				if isEnglish {
					textParts = append(textParts, "Note: "+truncateRunes(r, 120))
				} else {
					textParts = append(textParts, "备注: "+truncateRunes(r, 120))
				}
			}
			body := strings.Join(textParts, "；")
			if body == "" {
				if isEnglish {
					body = "Progress updated"
				} else {
					body = "更新进度"
				}
			}
			fmt.Fprintf(&sb, "  - %s %s%s%s\n", ts, target, body, progressPart)
		}
	}

	return sb.String()
}

func effectiveTodoProgress(todo store.Todo) int {
	if len(todo.Subitems) > 0 {
		total := 0
		for _, sub := range todo.Subitems {
			if sub.IsCompleted {
				total += 100
			} else {
				total += max(0, min(100, sub.Progress))
			}
		}
		return int(math.Round(float64(total) / float64(len(todo.Subitems))))
	}
	if todo.IsCompleted {
		return 100
	}
	return max(0, min(100, todo.Progress))
}

func normalizeDateKey(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) >= 10 {
		return trimmed[:10]
	}
	return ""
}

func currentWeekRange(today time.Time) (time.Time, time.Time) {
	offset := (int(today.Weekday()) + 6) % 7 // Monday = 0, Sunday = 6
	start := today.AddDate(0, 0, -offset)
	end := start.AddDate(0, 0, 6)
	return start, end
}

func zhWeekday(w time.Weekday) string {
	switch w {
	case time.Monday:
		return "星期一"
	case time.Tuesday:
		return "星期二"
	case time.Wednesday:
		return "星期三"
	case time.Thursday:
		return "星期四"
	case time.Friday:
		return "星期五"
	case time.Saturday:
		return "星期六"
	default:
		return "星期日"
	}
}

func formatPriorityLabel(priority string, isEnglish bool) string {
	switch strings.ToLower(strings.TrimSpace(priority)) {
	case "q1":
		if isEnglish {
			return "Q1 Urgent & Important"
		}
		return "Q1 重要且紧急"
	case "q2":
		if isEnglish {
			return "Q2 Important"
		}
		return "Q2 重要不紧急"
	case "q3":
		if isEnglish {
			return "Q3 Urgent"
		}
		return "Q3 紧急不重要"
	default:
		if isEnglish {
			return "Q4 Normal"
		}
		return "Q4 普通"
	}
}

func truncateRunes(s string, limit int) string {
	runes := []rune(s)
	if len(runes) <= limit {
		return s
	}
	return string(runes[:limit]) + "..."
}
