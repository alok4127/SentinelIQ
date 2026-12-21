package io.sentineliq.api.dto;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.util.List;

/** Stable wire format for the paginated lists. Keep totals at the top level for existing clients. */
public record PageResponse<T>(
        List<T> content, PageInfo pageable, boolean last, long totalElements, int totalPages,
        boolean first, int size, int number, SortInfo sort, int numberOfElements, boolean empty) {

    public static <T> PageResponse<T> from(Page<T> page) {
        Pageable request = page.getPageable();
        SortInfo sort = SortInfo.from(page.getSort());
        PageInfo info = new PageInfo(request.getPageNumber(), request.getPageSize(),
                SortInfo.from(request.getSort()), request.getOffset(), request.isPaged(), request.isUnpaged());
        return new PageResponse<>(page.getContent(), info, page.isLast(), page.getTotalElements(),
                page.getTotalPages(), page.isFirst(), page.getSize(), page.getNumber(), sort,
                page.getNumberOfElements(), page.isEmpty());
    }

    public record PageInfo(int pageNumber, int pageSize, SortInfo sort, long offset,
                           boolean paged, boolean unpaged) {}

    public record SortInfo(boolean empty, boolean sorted, boolean unsorted) {
        private static SortInfo from(Sort sort) {
            return new SortInfo(sort.isEmpty(), sort.isSorted(), sort.isUnsorted());
        }
    }
}
