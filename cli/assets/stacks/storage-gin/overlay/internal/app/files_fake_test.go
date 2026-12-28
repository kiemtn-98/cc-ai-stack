package app

import "api/internal/files"

// The tests of the program call no file route: the store is only asked for.
func (f *fakeDatabase) Files() files.Store { return nil }
