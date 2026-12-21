//go:build !windows

package main

const singleInstanceUniqueID = "com.liyq96.mine-todo.single-instance.v1"

type singleInstanceGuard struct{}

func nativeSingleInstance() bool { return false }

func acquireSingleInstance(_ string) (*singleInstanceGuard, bool, error) {
	return &singleInstanceGuard{}, true, nil
}

func (g *singleInstanceGuard) Watch(_ func()) {}

func (g *singleInstanceGuard) Release() {}
