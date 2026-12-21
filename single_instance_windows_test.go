//go:build windows

package main

import (
	"fmt"
	"testing"
	"time"
)

func TestSingleInstanceGuardBlocksDuplicatesAndActivatesPrimary(t *testing.T) {
	uniqueID := fmt.Sprintf("com.liyq96.mine-todo.test.%d", time.Now().UnixNano())

	primary, acquired, err := acquireSingleInstance(uniqueID)
	if err != nil {
		t.Fatalf("acquire primary instance: %v", err)
	}
	if !acquired || primary == nil {
		t.Fatalf("expected primary instance to acquire lock")
	}
	defer primary.Release()

	activated := make(chan struct{}, 2)
	primary.Watch(func() {
		activated <- struct{}{}
	})

	second, acquiredSecond, err := acquireSingleInstance(uniqueID)
	if err != nil {
		t.Fatalf("acquire second instance: %v", err)
	}
	if acquiredSecond || second != nil {
		if second != nil {
			second.Release()
		}
		t.Fatalf("expected second instance to be blocked")
	}

	select {
	case <-activated:
	case <-time.After(2 * time.Second):
		t.Fatalf("expected primary instance activation callback to fire")
	}

	primary.Release()

	reacquired, ok, err := acquireSingleInstance(uniqueID)
	if err != nil {
		t.Fatalf("reacquire after release: %v", err)
	}
	if !ok || reacquired == nil {
		t.Fatalf("expected lock to be re-acquirable after Release()")
	}
	reacquired.Release()
}
