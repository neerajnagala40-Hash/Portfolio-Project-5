// "My urgent tasks": the server ranks (min-heap, top k); the client shows.
import { createSlice } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';

export const fetchUrgent = apiThunk('urgent/fetch', async function fetchUrgent(limit = 20) {
  return (await http.get('/me/urgent', { params: { limit } })).data;
});

const urgentSlice = createSlice({
  name: 'urgent',
  initialState: { items: [], meta: null, status: 'idle', error: null },
  reducers: {},
  extraReducers: function build(builder) {
    builder
      .addCase(fetchUrgent.pending, function loading(state) { state.status = 'loading'; state.error = null; })
      .addCase(fetchUrgent.fulfilled, function loaded(state, action) {
        state.status = 'succeeded';
        state.items = action.payload.cards;
        state.meta = action.payload.meta;
      })
      .addCase(fetchUrgent.rejected, function failed(state, action) { state.status = 'failed'; state.error = action.payload; });
  }
});

export default urgentSlice.reducer;
export function selectUrgent(state) { return state.urgent; }
